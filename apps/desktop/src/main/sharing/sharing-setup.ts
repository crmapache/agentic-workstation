import { createHash } from 'node:crypto'
import { hostname } from 'node:os'
import { join } from 'node:path'

import { app } from 'electron'

import type { ProviderId } from '@shared/providers'
import type { ShareOffer } from '@shared/sharing'

import { IS_MAC } from '../platform'
import type { ProviderPanels } from '../provider-panels'
import type { ConnectorsService } from '../connectors/connectors-service'
import { broadcast } from '../ipc/broadcast'
import { relayUrlFor } from '../remote/relay-url'
import { JsonFile } from '../storage/json-file'
import type { AgentPanel } from '../agents/panel/agent-panel'
import type { ModelConnections } from '../opencode/connections/model-connections'
import { openAiBaseUrl } from '../opencode/connections/opencode-config'
import { safeVault } from '../remote/store/safe-vault'
import { GuestHomes } from './guest-homes'
import { SharingService } from './sharing-service'
import type { SharedAccountsSource } from './guest/shared-accounts'
import { HandsDesk } from './hands/hands-desk'
import { HANDS_SERVER } from './hands/hands-server'
import { startAcpAgent } from './host/acp-agent'
import { startClaudeAgent } from './host/claude-agent'
import { startCodexAgent } from './host/codex-agent'
import type { SharedConnection } from './host/models-agent'
import { startModelsAgent } from './host/models-agent'
import type { StoredSharing } from './store/sharing-state'

const SHARING_FILE = 'sharing.json'

/** Чистые профили гостей: по папке на ключ. */
const HOMES_DIR = 'shared-homes'

/** Провайдеры, которыми эта IDE умеет делиться. */
const SHARED_PROVIDERS: readonly ProviderId[] = [
  'claude',
  'codex',
  // На Windows её процесс нечем закрыть (host/acp-recipe.ts): ключ был бы нерабочим.
  ...(IS_MAC ? (['antigravity'] as const) : []),
  'kimi',
]

/** Свои вошедшие аккаунты панели: чужим по ключу делиться нельзя, без входа - нечем. */
const offersOf = (provider: ProviderId, panel: AgentPanel): ShareOffer[] =>
  panel
    .getState()
    .accounts.accounts.filter((account) => !account.shared && account.signedIn !== false)
    .map(({ id, alias, email, plan }) => ({
      provider,
      accountId: id,
      name: alias || email,
      plan,
    }))

/** Свои подключения моделей, которые сейчас отвечают. */
const modelOffers = (models: ModelConnections): ShareOffer[] =>
  models.own
    .filter((connection) => connection.state === 'ok')
    .map(({ id, label }) => ({ provider: 'opencode', accountId: id, name: label, plan: '' }))

/** Кто за подключением: адрес и ключ - отпечатком, в книге ключей им самим не место. */
const digest = (text: string): string => createHash('sha256').update(text).digest('hex')

const connectionOf = (models: ModelConnections, id: string): SharedConnection | null => {
  const connection = models.own.find((one) => one.id === id && one.state === 'ok')

  return connection
    ? { baseUrl: openAiBaseUrl(connection), key: models.keyOf(id), models: connection.models }
    : null
}

/**
 * Общие аккаунты IDE (ADR 0309): служба ключей и связи, агенты гостей на аккаунтах панелей и чужие
 * аккаунты в списках этих панелей.
 */
export const startSharing = async (options: {
  userData: string
  panels: Pick<
    ProviderPanels,
    'claude' | 'codex' | 'kimi' | 'antigravity' | 'openModels' | 'byProvider'
  >
  connectors: Pick<ConnectorsService, 'gatewayFor' | 'goals'>
}): Promise<SharingService> => {
  const { userData, panels, connectors } = options
  const { claude, codex, kimi, antigravity, openModels } = panels
  const agents = { kimi, antigravity }
  const desk = new HandsDesk(userData, (path, own) => connectors.gatewayFor(path, own))
  const root = join(userData, HOMES_DIR)
  const homes = new GuestHomes(root)
  const tellPanels = () => {
    claude.sharing.changed()
    void codex.sharing.changed()
    for (const panel of Object.values(agents)) panel.sharing.changed()
    openModels.models.shared.changed()
  }
  const sharing = await SharingService.load({
    file: new JsonFile<StoredSharing>(join(userData, SHARING_FILE), { mode: 0o600 }),
    vault: safeVault,
    relayUrl: relayUrlFor(process.env, app.isPackaged),
    machine: () => ({ label: hostname().replace(/\.local$/, ''), app: app.getVersion() }),
    startAgent: (start) => {
      const { provider } = start.key

      if (provider === 'codex') {
        return startCodexAgent({ root, account: (id) => codex.sharing.toShare(id) }, start)
      }

      if (provider === 'opencode') {
        return startModelsAgent({ connection: (id) => connectionOf(openModels.models, id) }, start)
      }

      if (provider === 'claude') {
        return startClaudeAgent({ root, account: (id) => claude.sharing.toShare(id) }, start)
      }

      return startAcpAgent(
        {
          provider,
          root,
          account: async () => {
            const cli = await agents[provider].agent.locate()

            return cli && { cli, home: join(userData, provider, 'home') }
          },
        },
        start,
      )
    },
    whoIs: async (provider, accountId) => {
      if (provider === 'claude') return claude.sharing.whoIs(accountId)
      if (provider === 'codex') return codex.sharing.whoIs(accountId)

      if (provider !== 'opencode') return agents[provider].account.saved.email

      const connection = connectionOf(openModels.models, accountId)

      return connection ? digest(`${connection.baseUrl} ${connection.key}`) : ''
    },
    forget: homes.forget,
    offers: () => [
      ...SHARED_PROVIDERS.flatMap((id) => offersOf(id, panels.byProvider[id].panel)),
      ...modelOffers(openModels.models),
    ],
    onView: (view) => {
      broadcast('sharing:state', view)
      tellPanels()
    },
  })

  void homes.sweep(new Set(sharing.view().shared.map(({ id }) => id)))

  const source: SharedAccountsSource = {
    joined: () => sharing.joined(),
    openAgent: (keyId, request, ports) => sharing.openAgent(keyId, request, ports),
  }

  claude.sharing.desk = desk
  claude.sharing.shared.attach(source)
  codex.sharing.accounts.attach(source)
  for (const panel of Object.values(agents)) {
    panel.sharing.desk = desk
    panel.sharing.accounts.attach(source)
  }
  openModels.models.shared.attach(source)
  connectors.goals.serveIde(HANDS_SERVER, (launch) => desk.serverOf(launch.conversationId))
  tellPanels()

  return sharing
}
