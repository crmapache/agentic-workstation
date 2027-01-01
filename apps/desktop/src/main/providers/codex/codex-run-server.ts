import { CODEX_CLIENT } from '../../codex/codex.constants'
import type { AppServerEvents } from '../../codex/app-server/app-server-process'
import { AppServerProcess } from '../../codex/app-server/app-server-process'
import type { CodexCli } from '../../codex/cli/codex-locator'
import { connectorArgs, GATEWAY_TOKEN_ENV } from '../../codex/conversation/codex-connectors'
import type { GatewayLaunch } from '../../connectors/gateway/launches'
import type { SessionSpec } from '../../scenarios/engine/scenario-session'
import { noBuiltInToolsArgs } from './codex-restrictions'
import type { CodexRunHost } from './codex-run-process'

export type RunServerRequest = {
  host: CodexRunHost
  spec: SessionSpec
  place: { cwd: string; projectPath: string }
  cli: CodexCli
  connectors: GatewayLaunch | null
  /** Поток, который прогон продолжает; новый - null. */
  threadId: string | null
  events: AppServerEvents
}

/**
 * Процесс app-server прогона: обычный - с домом человека, в проекте «только проектный харнес» (ADR
 * 0319) - без него. Настройка - исходного проекта, даже когда очередь работает в worktree.
 */
export const openRunServer = async (request: RunServerRequest): Promise<AppServerProcess> => {
  const { host, spec, place, cli, connectors, threadId, events } = request
  const policy = host.isolation.policyOf(place.projectPath) ?? host.isolation.policyOf(place.cwd)
  const connectorOptions = { allowed: connectors?.allowed }
  // Разговор о коннекторе: веб-поиск Codex и больше ничего - ни команд, ни файлов.
  const args = spec.web ? ['-c', 'web_search="live"', ...noBuiltInToolsArgs()] : []

  if (policy) {
    const { accountId } = spec

    return host.isolation.open({
      policy,
      cwd: place.cwd,
      accountId,
      connectors,
      connectorOptions,
      args,
      threadId,
      events,
    })
  }

  const userServers = (await host.userMcpServers()) ?? []

  return new AppServerProcess(
    {
      binary: cli.binary,
      args: [...connectorArgs(connectors?.servers ?? [], userServers, connectorOptions), ...args],
      cwd: place.cwd,
      env: connectors ? { ...cli.env, [GATEWAY_TOKEN_ENV]: connectors.token } : cli.env,
      client: { ...CODEX_CLIENT, version: host.version() },
    },
    events,
  )
}
