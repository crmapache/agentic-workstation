import { stat } from 'node:fs/promises'

import { CODEX_CLIENT } from '../codex.constants'
import type { AppServerEvents } from '../app-server/app-server-process'
import { AppServerProcess } from '../app-server/app-server-process'
import type { CodexCli } from '../cli/codex-locator'
import { noteShortfall } from '../isolation/shortfall-note'
import type { ChildSpec, LineTransport } from '../../process/line-transport'
import type { HarnessPolicy } from '../../project-harness/project-harness'
import type { AgentDriver } from '../../agents/conversation/agent-parts'
import type { ConversationRuntime } from '../../agents/conversation/conversation-runtime'
import type { GatewayLaunch } from '../../connectors/gateway/launches'
import { connectorArgs, GATEWAY_TOKEN_ENV } from './codex-connectors'
import type { CodexHost } from './codex-conversation'
import { codexOf, attachCodex } from './codex-conversation'
import { CodexSession } from './codex-session'

/**
 * Коннекторы IDE для нового процесса (как у Claude): ключ шлюза - в памяти, на диск ничего не
 * пишется, поэтому и не выдаться ему нечему. Процесс сразу назван разговором.
 */
const connectorsLaunch = (runtime: ConversationRuntime): GatewayLaunch | null => {
  const launch = codexOf(runtime).host.connectors(runtime.meta.projectPath)

  launch?.own({
    conversationId: runtime.meta.id,
    workDir: runtime.meta.projectPath,
    provider: 'codex',
  })

  if (launch) runtime.attachConnectors(launch)

  return launch
}

/** Свой процесс Codex: коннекторы - флагами, ключ шлюза - в окружении. */
const localProcess = async (
  runtime: ConversationRuntime,
  cli: CodexCli,
  connectors: GatewayLaunch | null,
): Promise<ChildSpec> => ({
  binary: cli.binary,
  args: connectorArgs(connectors?.servers ?? [], await codexOf(runtime).host.userMcpServers(), {
    allowed: connectors?.allowed,
  }),
  cwd: runtime.meta.projectPath,
  env: connectors ? { ...cli.env, [GATEWAY_TOKEN_ENV]: connectors.token } : cli.env,
})

/** Процесс без личного слоя (ADR 0319): не поднялся - ключ шлюза отзывается, отказ идёт наверх. */
const isolatedServer = async (
  runtime: ConversationRuntime,
  policy: HarnessPolicy,
  connectors: GatewayLaunch | null,
  events: AppServerEvents,
): Promise<AppServerProcess> => {
  const { host } = codexOf(runtime)
  const { projectPath, sessionId, fork } = runtime.meta

  try {
    return await host.isolation().open({
      policy,
      cwd: projectPath,
      accountId: host.accountId(runtime),
      connectors,
      connectorOptions: { allowed: connectors?.allowed },
      threadId: sessionId || (fork?.sourceSessionId ?? null),
      events,
    })
  } catch (error) {
    connectors?.release()
    throw error
  }
}

/** Процесс у хозяина не поднялся - ключ шлюза, выданный ему, отзывается. */
const released = async (
  remote: Promise<LineTransport>,
  connectors: GatewayLaunch | null,
): Promise<LineTransport> => {
  try {
    return await remote
  } catch (error) {
    connectors?.release()
    throw error
  }
}

/** Обычный процесс: свой или у хозяина чужого аккаунта. */
const openServer = async (
  runtime: ConversationRuntime,
  cli: CodexCli,
  connectors: GatewayLaunch | null,
  client: typeof CODEX_CLIENT & { version: string },
  events: AppServerEvents,
): Promise<AppServerProcess> => {
  const { projectPath, sessionId, fork } = runtime.meta
  const remote = codexOf(runtime).host.remote({
    cli,
    connectors,
    projectPath,
    threadId: sessionId || (fork?.sourceSessionId ?? null),
  })

  return new AppServerProcess(
    remote
      ? { client, lines: await released(remote, connectors) }
      : { client, ...(await localProcess(runtime, cli, connectors)) },
    events,
  )
}

/**
 * Драйвер Codex для разговоров ядра (ADR 0083): сессия - процесс `codex app-server` в папке
 * проекта на выбранном аккаунте, поток разговора в нём; режим, модель и усилие - на каждом
 * ходе, поэтому смена настроек сессии ничего не шлёт. host - сервис панели, берётся при
 * каждом вызове: он же держит драйвер.
 */
export const codexDriver = (host: () => CodexHost): AgentDriver => ({
  attach: (runtime) => {
    const codex = attachCodex(runtime, host())

    return { feed: codex.feed, shells: codex.shells }
  },

  open: async (runtime) => {
    const codex = codexOf(runtime)
    const cli = await codex.host.cli()

    if (!cli) {
      runtime.update({ error: 'cli-not-found' })

      return null
    }

    const info = await stat(runtime.meta.projectPath).catch(() => null)

    // Папку проекта удалили или переименовали, пока он открыт: Codex упал бы на cwd.
    if (!info?.isDirectory()) {
      runtime.update({ error: 'project-missing' })

      return null
    }

    let session: CodexSession | null = null
    const policy = codex.host.isolation().policyOf(runtime.meta.projectPath)
    const connectors = connectorsLaunch(runtime)
    const client = { ...CODEX_CLIENT, version: codex.host.version() }
    const events: AppServerEvents = {
      onNotification: (method, params) => session?.handleNotification(method, params),
      onServerRequest: (id, method, params) => session?.handleServerRequest(id, method, params),
      onExit: (code, stderrTail) => {
        // Процесс кончился - его ключ шлюза и процессы команд больше не нужны.
        connectors?.release()
        session?.handleExit(code, stderrTail)
      },
    }
    const server = policy
      ? await isolatedServer(runtime, policy, connectors, events)
      : await openServer(runtime, cli, connectors, client, events)

    session = new CodexSession(runtime, server)

    try {
      const opened = await session.begin()

      if (policy) await noteShortfall(runtime, server, opened)
    } catch (error) {
      connectors?.release()
      void server.stop()
      throw error
    }

    codex.session = session

    return session
  },

  // Всё едет с ходом (codex-session.ts): живой сессии сейчас слать нечего.
  setOptions: (runtime, options) => {
    const codex = codexOf(runtime)
    // Модель без быстрого уровня по каталогу снимает просьбу панели, и сама она не вернётся.
    // Уровень из конфига Codex не трогается: его Codex применит или выбросит сам.
    const losesFast =
      options.model !== undefined &&
      options.fastMode === undefined &&
      runtime.meta.fastMode === true &&
      codex.host.model(options.model)?.fast === false
    const fastMode = losesFast ? false : options.fastMode

    // Новая просьба - и отказ по прежней причине снова новость: строка FAST встанет опять.
    if (fastMode === true && runtime.meta.fastMode !== true) codex.fastNoted = ''

    runtime.update({
      ...(options.model !== undefined && { model: options.model }),
      ...(options.effort !== undefined && { effort: options.effort }),
      ...(options.permissionMode !== undefined && { permissionMode: options.permissionMode }),
      // Смена просьбы стирает прошлый ответ: он был о другой просьбе.
      ...(fastMode !== undefined && { fastMode, fastReport: undefined }),
    })
  },
})
