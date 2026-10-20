import type { McpListing, ToolsResult, McpTransport, PluginCatalog } from '@shared/claude-tools'
import { MCP_TRANSPORTS } from '@shared/claude-tools'

import type { CommandScope } from './phone-commands'

type Payload = Record<string, unknown>

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/**
 * Список MCP-серверов для телефона. Командная строка сервера наружу не идёт вовсе: это
 * путь по чужой домашней папке, а иногда и ключ в аргументе (RemoteFeed.forPhone в ACC).
 */
export const mcpServersMessage = (listing: McpListing): string =>
  JSON.stringify({
    type: 'mcpServers',
    servers: listing.servers.map((server) => ({
      name: server.name,
      status: server.status,
      scope: server.scope,
      transport: server.transport,
      command: '',
      error: server.error,
    })),
  })

const outcomeMessage = (type: string, result: ToolsResult, fallback: string): string =>
  JSON.stringify({ type, ok: result.ok, message: result.ok ? '' : result.detail || fallback })

/** Плагины - только читаются: установка запускает чужой код, это решается за столом. */
const pluginsMessages = (catalog: PluginCatalog): string[] => [
  JSON.stringify({
    type: 'plugins',
    installed: catalog.installed.map((plugin) => ({
      id: plugin.id,
      version: plugin.version,
      scope: plugin.scope,
      enabled: plugin.enabled,
    })),
    available: catalog.available.slice(0, 200).map((plugin) => ({
      id: plugin.id,
      name: plugin.name,
      description: plugin.description.slice(0, 300),
      marketplace: plugin.marketplace,
      installCount: plugin.installCount,
    })),
  }),
  JSON.stringify({
    type: 'marketplaces',
    // Папка на этой машине называется словами, а не путём.
    marketplaces: catalog.marketplaces.map((market) => ({
      name: market.name,
      source: /^[/~.]|^[A-Za-z]:/.test(market.source) ? 'a local path' : market.source,
    })),
  }),
]

/** Аккаунты - кто, а не как: ни папок хранилищ, ни ключей. */
const accountsMessage = (scope: CommandScope): string => {
  const { accounts } = scope.claude.getState()

  return JSON.stringify({
    type: 'accounts',
    accounts: accounts.accounts.map((account) => ({
      id: account.id,
      alias: account.alias,
      email: account.email,
      plan: account.plan,
      health: account.signedIn === null ? 'unknown' : account.signedIn ? 'present' : 'absent',
    })),
    capability: 'supported',
    current: accounts.current,
    pending: accounts.signingIn !== null,
  })
}

/**
 * MCP разговора, плагины и аккаунты - три экрана телефона о машине. MCP и аккаунты
 * управляются (дверь шире строки в `.mcp.json` уже есть - сообщение агенту), плагины
 * только читаются. Вход в MCP-сервер - за столом: колбэк браузера ждёт порт этой машины.
 */
export const runMachineCommand = async (scope: CommandScope, payload: Payload): Promise<void> => {
  const { claude } = scope
  const conversationId = scope.bridge.conversationOf(text(payload['sessionId']))
  const name = text(payload['name'])

  switch (payload['type']) {
    case 'mcpList':
      if (conversationId) scope.answer(mcpServersMessage(await claude.mcp.list(conversationId)))
      break
    case 'mcpReconnect':
      if (conversationId) {
        const outcome = await claude.mcp.act(conversationId, name, 'reconnect')

        scope.answer(outcomeMessage('mcpActionResult', outcome.result, 'Could not reconnect.'))
        scope.answer(mcpServersMessage(outcome.listing))
      }
      break
    case 'mcpAuthenticate':
      scope.answer(
        JSON.stringify({ type: 'mcpActionResult', ok: false, message: 'Sign in at the desk.' }),
      )
      break
    case 'mcpAdd': {
      const transport = MCP_TRANSPORTS.find(
        (item): item is McpTransport => item === (text(payload['transport']) || 'stdio'),
      )

      if (conversationId && name && transport) {
        const target = text(payload['command'])
        const outcome = await claude.mcp.add(conversationId, {
          name,
          transport,
          target,
          scope: 'local',
        })

        scope.answer(outcomeMessage('mcpActionResult', outcome.result, 'Could not add the server.'))
        scope.answer(mcpServersMessage(outcome.listing))
      }
      break
    }
    case 'mcpRemove': {
      const listing = conversationId ? await claude.mcp.list(conversationId) : null
      const server = listing?.servers.find((item) => item.name === name)
      const removable =
        server && (['local', 'project', 'user'] as const).find((item) => item === server.scope)

      if (conversationId && removable) {
        const outcome = await claude.mcp.remove(conversationId, name, removable)

        scope.answer(
          outcomeMessage('mcpActionResult', outcome.result, 'Could not remove the server.'),
        )
        scope.answer(mcpServersMessage(outcome.listing))
      }
      break
    }
    case 'pluginList':
    case 'marketplaceList':
      for (const message of pluginsMessages(await claude.plugins.catalog(scope.projectPath)))
        scope.answer(message)
      break
    case 'accountList':
      scope.answer(accountsMessage(scope))
      break
    case 'accountUse':
      claude.accounts.select(text(payload['id']))
      scope.answer(accountsMessage(scope))
      break
    case 'accountRename':
      claude.accounts.rename(text(payload['id']), text(payload['alias']).slice(0, 80))
      scope.answer(accountsMessage(scope))
      break
    case 'accountForget':
      await claude.accounts.forget(text(payload['id']))
      scope.answer(accountsMessage(scope))
      break
    case 'accountLogout':
      // Выход - только из обычного входа CLI (id пустой); у своих хранилищ его нет, их забывают.
      if (text(payload['id']) === '') await claude.accounts.logout()
      scope.answer(accountsMessage(scope))
      break
  }
}
