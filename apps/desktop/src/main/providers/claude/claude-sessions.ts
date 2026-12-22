import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { ScenarioCode } from '@shared/scenarios'

import type { ClaudeService } from '../../claude/claude-service'
import type { ClaudeCli } from '../../claude/cli/cli-locator'
import { CliProcess } from '../../claude/cli/cli-process'
import { CLI_ENV_OVERRIDES } from '../../claude/cli/cli.constants'
import { contextWindowEnv } from '../../claude/cli/context-window'
import type {
  SessionSpec,
  SessionWires,
  SessionProcess,
} from '../../scenarios/engine/scenario-session'
import { instructionEnv, projectSettings } from './claude-instructions'
import { scenarioEnv } from './claude-scenario-accounts'
import { scenarioArgs } from './claude-scenario-args'
import { DeferredProcess } from './deferred-process'

/**
 * Настройки уровня project (ADR 0242) файлом в данных IDE, один на папку: каждый подъём пишет его
 * заново - папки выше проекта те же, а файл мог пропасть.
 */
const projectSettingsFile = async (dataDir: string, cwd: string): Promise<string> => {
  const dir = join(dataDir, 'task-instructions')
  const file = join(dir, `${createHash('sha1').update(cwd).digest('hex').slice(0, 16)}.json`)

  await mkdir(dir, { recursive: true })
  await writeFile(file, JSON.stringify(projectSettings(cwd)), 'utf8')

  return file
}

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
export const claudeSessions = (claude: ClaudeService, dataDir: string): ClaudeSessions => {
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
        const connectors = await claude.connectors
          .configFor(place.projectPath, spec.ideServers ?? [])
          .catch(() => null)

        // Сессия - свой разговор: процессы одной сессии делят вкладки браузера, а файлы с диска
        // инструменты берут только из её папки (worktree очереди).
        connectors?.own({
          conversationId: spec.sessionId,
          workDir: place.cwd,
          provider: 'claude',
        })

        const settingsFile =
          spec.instructions === 'project'
            ? await projectSettingsFile(dataDir, place.cwd).catch(() => null)
            : null

        // Сессию остановили, пока писался конфиг шлюза: CLI с хуками проекта не нужен вовсе.
        if (!wanted()) {
          connectors?.release()

          return null
        }

        const { contextWindow } = claude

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
                { settingsFile, contextWindow },
              ),
              cwd: place.cwd,
              env: {
                ...contextWindowEnv(env, contextWindow, located.features),
                ...CLI_ENV_OVERRIDES,
                ...instructionEnv(spec.instructions),
              },
            },
            {
              onMessage: (message) => {
                // Ход кончился: курсор агента в Chrome и капсула Computer не ждут конца сессии.
                if (message.type === 'result') connectors?.idle()

                wires.onMessage(message)
              },
              onControlRequest: wires.onControlRequest,
              onExit: (code, stderrTail) => {
                connectors?.release()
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
