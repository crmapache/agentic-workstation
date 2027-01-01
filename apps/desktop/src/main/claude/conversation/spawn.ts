import { stat } from 'node:fs/promises'

import type { RemoteClaude } from '../accounts/claude-sharing'
import { buildLaunchArgs } from '../cli/cli-args'
import type { ClaudeCli } from '../cli/cli-locator'
import { CliProcess } from '../cli/cli-process'
import { CLI_ENV_OVERRIDES, CHECKPOINTS_VARIABLE } from '../cli/cli.constants'
import { windowFor, contextWindowEnv } from '../cli/context-window'
import { fileCheckpointing } from '../config/config-files'
import { findTranscript } from '../history/transcript-paths'
import { fastModeRequest } from '../panel/fast-mode'
import { repositoryOverrides } from '../settings/account-override'
import type { Environment } from '../../process/shell-env'
import { HarnessRefusal } from '../../project-harness/harness-refusal'
import type { ConversationRuntime } from '../../agents/conversation/conversation-runtime'
import { withLocalTime } from '../../agents/conversation/local-time-briefing'
import { releasedBriefing } from '../../agents/history/released-runs'
import { claudeOf } from './claude-conversation'
import { ClaudeSession } from './claude-session'
import type { ConnectorsLaunch } from './connectors-launch'

/**
 * Окружение процесса разговора. Копии файлов (откат кода) - только если человек их не
 * выключил настройкой `checkpoints`: так и терминал, и ACC; выключенная - переменной нет
 * вовсе, даже пришедшей из оболочки.
 */
const conversationEnv = (env: Environment, checkpoints: boolean): Environment =>
  Object.fromEntries(
    Object.entries({ ...env, ...CLI_ENV_OVERRIDES }).filter(
      ([name]) => checkpoints || name !== CHECKPOINTS_VARIABLE,
    ),
  )

/**
 * Коннекторы IDE для нового процесса. Конфиг не записался (диск полон, нет прав) - процесс
 * поднимается без них, а лента говорит об этом строкой: разговор важнее коннекторов. Процесс
 * сразу назван разговором (id вкладки): сессия браузера переживает смену процессов разговора.
 */
export const connectorsLaunch = async (
  runtime: ConversationRuntime,
  isIsolated = false,
): Promise<ConnectorsLaunch | null> => {
  const claude = claudeOf(runtime)
  const launch = await claude.host.mcpConfig(runtime.meta.projectPath).catch((error: unknown) => {
    // В проекте «только проектный харнес» коннекторы - часть описанного, без них работать нельзя.
    if (isIsolated) throw new HarnessRefusal('mcp', String(error))

    console.warn('[claude] конфиг коннекторов не записан', error)
    claude.feed.builder.addNotice('connectors-missing', '')

    return null
  })

  launch?.own({
    conversationId: runtime.meta.id,
    workDir: runtime.meta.projectPath,
    provider: 'claude',
  })

  if (launch) runtime.attachConnectors(launch)

  return launch
}

/** Разговор на чужом аккаунте (ADR 0309): процесс у хозяина, запуск собрал он. */
const openRemote = (
  runtime: ConversationRuntime,
  cli: ClaudeCli,
  { lines, release }: RemoteClaude,
): ClaudeSession => {
  const claude = claudeOf(runtime)
  let session: ClaudeSession | null = null
  const process = new CliProcess(
    { lines },
    {
      onMessage: (message) => session?.handleMessage(message),
      onControlRequest: (request) => session?.handleControlRequest(request),
      onExit: (code, stderrTail) => {
        release()
        session?.handleExit(code, stderrTail)
        claude.host.panel?.exited(runtime, process)
      },
    },
  )

  session = new ClaudeSession(runtime, process)
  session.state.askedWindow = windowFor(claude.host.contextWindow(), cli.features)

  if (runtime.meta.fastMode) process.control(fastModeRequest(true)).catch(() => undefined)

  return session
}

/**
 * Сессия Claude для разговора; null - папки проекта больше нет. Транскрипт сессии уже
 * есть - продолжить её (--resume), нет - начать с нашим id (--session-id), а
 * нерождённый форк - ответвить от источника: так id известен до первого ответа CLI, и
 * разговор переживёт перезапуск, даже если оборвался на первом же ходе.
 */
export const openClaudeSession = async (
  runtime: ConversationRuntime,
  cli: ClaudeCli,
): Promise<ClaudeSession | null> => {
  const { meta } = runtime
  const claude = claudeOf(runtime)
  const info = await stat(meta.projectPath).catch(() => null)

  // Папку проекта удалили или переименовали, пока он открыт: CLI упал бы с ENOENT.
  if (!info?.isDirectory()) {
    runtime.update({ error: 'project-missing' })

    return null
  }

  const resume = (await findTranscript(meta.projectPath, meta.sessionId)) !== null

  // Модель - к тому, что аккаунт умеет, до подъёма: CLI не отказывает в чужой модели на
  // старте, а падает на первом сообщении. Аргументы ниже читают её уже исправленной.
  claude.host.panel?.launching(runtime, claude.host.accountId(runtime))

  const remote = await claude.host.remote(runtime)

  if (remote) return openRemote(runtime, cli, remote)

  // До коннекторов: отказ харнеса не оставляет за собой ключ шлюза.
  const harness = await claude.host.prepareHarness({
    cwd: meta.projectPath,
    projectPath: meta.projectPath,
    sessionId: meta.sessionId,
    resume,
    fork: meta.fork,
  })
  const checkpoints = await fileCheckpointing(meta.projectPath, harness.isIsolated)
  const connectors = await connectorsLaunch(runtime, harness.isIsolated)
  const contextWindow = claude.host.contextWindow()
  let session: ClaudeSession | null = null

  try {
    const args = buildLaunchArgs(
      {
        sessionId: meta.sessionId,
        resume,
        model: runtime.meta.model,
        effort: meta.effort,
        permissionMode: meta.permissionMode,
        contextWindow,
        fork: harness.fork,
        mcpConfig: connectors?.path ?? null,
        allowedTools: connectors?.allowed,
        extraBriefing: withLocalTime(releasedBriefing(meta.sessionId)),
        levelArgs: harness.args,
      },
      cli.features,
    )

    const process = new CliProcess(
      {
        binary: cli.binary,
        args,
        cwd: meta.projectPath,
        env: {
          ...contextWindowEnv(conversationEnv(cli.env, checkpoints), contextWindow, cli.features),
          ...harness.env,
        },
      },
      {
        onMessage: (message) => session?.handleMessage(message),
        onControlRequest: (request) => session?.handleControlRequest(request),
        onExit: (code, stderrTail) => {
          // Процесс кончился - его ключ шлюза и процессы команд больше не нужны.
          connectors?.release()
          harness.exited()
          session?.handleExit(code, stderrTail)
          claude.host.panel?.exited(runtime, process)
        },
      },
    )

    session = new ClaudeSession(runtime, process)
    session.state.askedWindow = windowFor(contextWindow, cli.features)
  } catch (error) {
    connectors?.release()
    harness.exited()
    throw error
  }

  // Быстрый режим ездит с разговором: просьба - первой строкой, CLI берёт её до первого
  // сообщения (аргументом нельзя - это JSON, а кавычки в аргументах запрещены).
  if (meta.fastMode) {
    session.process.control(fastModeRequest(true)).catch(() => undefined)
  }

  // CLI кладёт `env` репозитория поверх окружения процесса: выбранный в панели аккаунт
  // молча не в деле - лента говорит об этом строкой SETTINGS. На обычном входе это просто
  // то, как устроен проект (как в ACC).
  if (claude.host.accountId(runtime) !== '') {
    claude.feed.builder.noteOutranked(await repositoryOverrides(meta.projectPath))
  }

  return session
}
