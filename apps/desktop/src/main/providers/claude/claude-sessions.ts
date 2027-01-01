import type { ScenarioCode } from '@shared/scenarios'

import { idleAfterTurn } from '../run-idle'
import type { ClaudeService } from '../../claude/claude-service'
import { HarnessRefusal } from '../../project-harness/harness-refusal'
import type { ClaudeCli } from '../../claude/cli/cli-locator'
import { CliProcess } from '../../claude/cli/cli-process'
import { CLI_ENV_OVERRIDES } from '../../claude/cli/cli.constants'
import { contextWindowEnv } from '../../claude/cli/context-window'
import type {
  SessionSpec,
  SessionWires,
  SessionProcess,
} from '../../scenarios/engine/scenario-session'
import { scenarioEnv } from './claude-scenario-accounts'
import { scenarioArgs } from './claude-scenario-args'
import { DeferredProcess } from './deferred-process'

/** Где идёт процесс: папка (у очереди - её worktree) и проект, по которому даны коннекторы. */
export type SessionPlace = { cwd: string; projectPath: string }

export type ClaudeSessions = {
  /** CLI на месте; null - можно поднимать процессы. */
  prepare: () => Promise<ScenarioCode | null>
  spawn: (spec: SessionSpec, place: SessionPlace, wires: SessionWires) => SessionProcess | null
}

/**
 * Процессы `claude -p` без вкладки - для голов и карточек сценариев и для прогонов заданий:
 * аккаунт из спецификации, коннекторы IDE по исходному проекту, поток JSON в обе стороны.
 * CLI ищется на каждом prepare - его могли поставить или обновить, пока IDE открыта; spawn
 * без prepare процесса не поднимет.
 */
export const claudeSessions = (claude: ClaudeService): ClaudeSessions => {
  let cli: ClaudeCli | null = null

  return {
    prepare: async () => {
      cli = await claude.cli.locate()

      return cli ? null : 'noClaude'
    },
    spawn: (spec, place, wires) => {
      const located = cli
      const env = located && scenarioEnv(claude, spec.accountId, located.env)

      if (!located || !env) return null

      return new DeferredProcess(async (wanted) => {
        const harness = await claude.isolation.prepare({
          level: spec.instructions,
          cwd: place.cwd,
          projectPath: place.projectPath,
          sessionId: spec.sessionId,
          resume: spec.resume,
        })
        const connectors = await claude.connectors
          .configFor(place.projectPath, spec.ideServers ?? [])
          .catch((error: unknown) => {
            if (harness.isIsolated) throw new HarnessRefusal('mcp', String(error))

            return null
          })

        // Сессия - свой разговор: процессы одной сессии делят вкладки браузера, а файлы с диска
        // инструменты берут только из её папки (worktree очереди).
        connectors?.own({
          conversationId: spec.sessionId,
          workDir: place.cwd,
          provider: 'claude',
        })

        // Сессию остановили, пока писался конфиг шлюза: CLI с хуками проекта не нужен вовсе.
        if (!wanted()) {
          connectors?.release()

          return null
        }

        const { contextWindow } = claude
        const readIdle = idleAfterTurn(() => connectors?.idle())

        try {
          return new CliProcess(
            {
              binary: located.binary,
              args: scenarioArgs(
                {
                  ...spec,
                  mcpConfig: connectors?.path ?? null,
                  allowedTools: connectors?.allowed,
                },
                located.features,
                { levelArgs: harness.args, contextWindow },
              ),
              cwd: place.cwd,
              env: {
                ...contextWindowEnv(env, contextWindow, located.features),
                ...CLI_ENV_OVERRIDES,
                ...harness.env,
              },
            },
            {
              onMessage: (message) => {
                readIdle(message)
                wires.onMessage(message)
              },
              onControlRequest: wires.onControlRequest,
              onExit: (code, stderrTail) => {
                connectors?.release()
                harness.exited()
                wires.onExit(code, stderrTail)
              },
            },
          )
        } catch (error) {
          connectors?.release()
          throw error
        }
      }, wires)
    },
  }
}
