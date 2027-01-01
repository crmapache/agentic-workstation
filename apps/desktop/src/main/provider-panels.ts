import { join } from 'node:path'

import { shell } from 'electron'

import type { AgentPanelState } from '@shared/conversation'
import type { FeedPatch } from '@shared/conversation-feed'
import { KIMI_CAPABILITIES, ANTIGRAVITY_CAPABILITIES } from '@shared/panel-capabilities'
import type { ConversationCall } from '@shared/panel-prefs'
import type { ProviderId } from '@shared/providers'
import { PROVIDER_IDS } from '@shared/providers'

import type { StoredAcpAccount } from './acp/acp-account'
import { AcpPanel } from './acp/acp-panel'
import { antigravityAgent } from './antigravity/antigravity-agent'
import { ClaudeService } from './claude/claude-service'
import { CodexService } from './codex/codex-service'
import type { ConnectorsService } from './connectors/connectors-service'
import { broadcast } from './ipc/broadcast'
import { kimiAgent } from './kimi/kimi-agent'
import { OpenModelsService } from './opencode/opencode-service'
import type { ProjectHarnessParts } from './project-harness/harness-desk'
import { HarnessDesk } from './project-harness/harness-desk'
import { loadHarnessRuntime } from './project-harness/harness-runtime'
import type { SoundsService } from './sounds/sounds-service'
import { ELECTRON_CIPHER } from './storage/electron-cipher'
import { JsonFile } from './storage/json-file'
import { Vault } from './storage/vault'
import { openExternalWeb } from './window/open-external'
import type { AgentPanel } from './agents/panel/agent-panel'
import { PanelRegistry } from './agents/panel/panel-registry'
import type { StoredPanel } from './agents/panel/panel-state'
import type { StoredAccounts } from './claude/accounts/account-store'
import { CodexAccounts } from './codex/account/codex-accounts'
import type { StoredCodexAccounts } from './codex/account/codex-accounts'
import type { GatewayLaunch } from './connectors/gateway/launches'
import { ConnectionStore } from './opencode/connections/connection-store'
import type { StoredConnections } from './opencode/connections/connection-store'
import { ModelConnections } from './opencode/connections/model-connections'

/** Подключения моделей панели открытых моделей и их ключи - своими файлами в userData. */
const OPEN_MODELS_FILE = 'open-models.json'
const OPEN_MODELS_VAULT = 'open-models.vault'

/**
 * Кому сверх окна нужны события панелей: статистика, Remote Control, локальная история. Они
 * поднимаются позже панелей, поэтому их зовут через функции, а не берут готовыми.
 */
export type PanelObservers = {
  /** Состояние панели любого провайдера: список провайдеров, статистика, Remote Control. */
  state: (provider: ProviderId, state: AgentPanelState) => void
  /**
   * Заплатка ленты любого провайдера: локальной истории (правки агента), телефону и капсуле
   * Computer. id разговора - UUID вкладки, по нему и находят его панель.
   */
  feed: (patch: FeedPatch) => void
  /** Разговор любого провайдера позвал человека: телефону - каждый повод, и выключенный в звуках. */
  call: (call: ConversationCall) => void
}

/**
 * Панель провайдера для общих проходов: реестр, перемены коннекторов, шлюз, выход. Свои связи у
 * каждого (у Claude - файл `--mcp-config` и имя сервера, у остальных - ключ шлюза в памяти).
 */
export type ProviderPanel = {
  panel: AgentPanel
  connectors: {
    serversChanged: (affects: (projectPath: string) => boolean) => void
    serverChanged: (serverName: string) => void
  }
  attach: (connectors: ConnectorsService) => void
}

export type ProviderPanels = {
  claude: ClaudeService
  codex: CodexService
  antigravity: AcpPanel
  kimi: AcpPanel
  openModels: OpenModelsService
  /**
   * Те же панели таблицей по всем провайдерам (ADR 0093): реестр, коннекторы, шлюз и выход идут
   * по ней - провайдер без строки не соберётся, а пропуск в одном из списков больше негде сделать.
   */
  byProvider: Record<ProviderId, ProviderPanel>
  /** Каналы agent:* находят панель по провайдеру. */
  registry: PanelRegistry
  /** «Только проектный харнес» (ADR 0319): прогонам, проверкам заданий и виду Harness. */
  projectHarness: ProjectHarnessParts
}

/** Связи коннекторов панели, которая берёт ключ шлюза в памяти (всё, кроме Claude Code). */
const gatewayPanel = (
  panel: AgentPanel & {
    connectors: {
      serversChanged: (affects: (projectPath: string) => boolean) => void
      serverChanged: () => void
      configFor: (projectPath: string, ideServers?: readonly string[]) => GatewayLaunch | null
    }
  },
): ProviderPanel => ({
  panel,
  connectors: {
    serversChanged: (affects) => panel.connectors.serversChanged(affects),
    serverChanged: () => panel.connectors.serverChanged(),
  },
  attach: (connectors) => {
    panel.connectors.configFor = (projectPath, ideServers) =>
      connectors.gatewayFor(projectPath, ideServers)
  },
})

/**
 * Панели провайдеров ИИ (ADR 0083): Claude Code, Codex и открытые модели (OpenCode, ADR 0084),
 * у каждой свой файл состояния, свои вкладки, настройки и лимиты; события окну - с провайдером. Зов окну - только не выключенный
 * в Settings → Sounds.
 */
export const startProviderPanels = async (options: {
  userData: string
  version: string
  sounds: SoundsService
  observers: PanelObservers
}): Promise<ProviderPanels> => {
  const { userData, sounds, observers } = options
  const registry = new PanelRegistry()
  // Проекты «только проектный харнес» (ADR 0319) - до первого процесса любого провайдера.
  const runtime = await loadHarnessRuntime(userData)
  const { harness } = runtime

  /** События панели любого провайдера: окну с провайдером, наблюдателям, звук - если не выключен. */
  const panelEvents = (provider: ProviderId) => ({
    onState: (state: AgentPanelState) => {
      broadcast('agent:state', { provider, state })
      observers.state(provider, state)
    },
    onFeed: (patch: FeedPatch) => {
      broadcast('agent:feed', { provider, patch })
      observers.feed(patch)
    },
    // Телефону - каждый повод, окну - только не выключенный в Settings → Sounds.
    onCall: (call: ConversationCall) => {
      observers.call(call)
      if (!sounds.isMuted(call.reason)) broadcast('agent:call', { provider, call })
    },
  })
  const claude = await ClaudeService.load(
    new JsonFile<StoredPanel>(join(userData, 'claude.json')),
    { ...panelEvents('claude'), openPath: (path) => shell.openPath(path) },
    {
      file: new JsonFile<StoredAccounts>(join(userData, 'claude-accounts.json')),
      dir: join(userData, 'claude-accounts'),
    },
    runtime,
  )
  const codexAccounts = await CodexAccounts.load(
    new JsonFile<StoredCodexAccounts>(join(userData, 'codex-accounts.json')),
    join(userData, 'codex-accounts'),
  )
  const codex = await CodexService.load(
    new JsonFile<StoredPanel>(join(userData, 'codex.json')),
    { ...panelEvents('codex'), openUrl: (url) => openExternalWeb(url) },
    options.version,
    codexAccounts,
    runtime,
  )
  // Подключения моделей зовут панель, когда поменялись, а панель держит их: связь - через let.
  let openModels: OpenModelsService | null = null
  const connections = new ModelConnections(
    await ConnectionStore.load(
      new JsonFile<StoredConnections>(join(userData, OPEN_MODELS_FILE)),
      await Vault.load(join(userData, OPEN_MODELS_VAULT), ELECTRON_CIPHER),
    ),
    () => openModels?.connectionsChanged(),
  )

  openModels = await OpenModelsService.load(
    new JsonFile<StoredPanel>(join(userData, 'opencode.json')),
    {
      ...panelEvents('opencode'),
      onConnections: (state) => broadcast('openModels:connections', state),
    },
    connections,
    join(userData, 'opencode'),
    harness,
  )

  const antigravityRoot = join(userData, 'antigravity')
  const antigravity = await AcpPanel.load(
    new JsonFile<StoredPanel>(join(userData, 'antigravity.json')),
    panelEvents('antigravity'),
    {
      agent: antigravityAgent(antigravityRoot),
      capabilities: ANTIGRAVITY_CAPABILITIES,
      root: antigravityRoot,
      harness,
      version: options.version,
      accountFile: new JsonFile<StoredAcpAccount>(join(antigravityRoot, 'account.json')),
    },
  )
  const kimiRoot = join(userData, 'kimi')
  const kimi = await AcpPanel.load(
    new JsonFile<StoredPanel>(join(userData, 'kimi.json')),
    panelEvents('kimi'),
    {
      agent: kimiAgent(kimiRoot),
      capabilities: KIMI_CAPABILITIES,
      root: kimiRoot,
      harness,
      version: options.version,
      accountFile: new JsonFile<StoredAcpAccount>(join(kimiRoot, 'account.json')),
    },
  )

  const byProvider: Record<ProviderId, ProviderPanel> = {
    claude: {
      panel: claude,
      connectors: {
        serversChanged: (affects) => claude.connectors.serversChanged(affects),
        serverChanged: (serverName) => claude.connectors.serverChanged(serverName),
      },
      // Claude Code - файлом `--mcp-config`, остальные - ключом шлюза в памяти.
      attach: (connectors) => {
        claude.connectors.configFor = (projectPath, ideServers) =>
          connectors.mcpConfigFor(projectPath, ideServers)
      },
    },
    codex: gatewayPanel(codex),
    antigravity: gatewayPanel(antigravity),
    kimi: gatewayPanel(kimi),
    opencode: gatewayPanel(openModels),
  }

  for (const id of PROVIDER_IDS) registry.add(id, byProvider[id].panel)
  // Харнес проекта поменяли: живой процесс доводит ход, а следующий поднимается уже по-новому.
  harness.onChange((root) => {
    for (const id of PROVIDER_IDS) {
      byProvider[id].panel.restartIn((path) => harness.ownerOf(path) === root)
    }
  })
  // Вопрос сбоку (/btw): цепочка вкладки - окну событием, ответы приходят сами.
  claude.panel.aside.onChange = (view) => broadcast('claudePanel:aside', view)
  // Разговор удалён насовсем (ADR 0155): окно забывает его черновик, закреплённое и ленту.
  registry.onErased((provider, { conversationIds }) =>
    broadcast('agent:deleted', { provider, conversationIds }),
  )

  const harnessDesk = new HarnessDesk({
    harness,
    codexHooks: (policy) => codex.isolation.hooks(policy),
  })

  return {
    claude,
    codex,
    antigravity,
    kimi,
    openModels,
    byProvider,
    registry,
    projectHarness: { policies: harness, desk: harnessDesk },
  }
}

/**
 * Что коннекторам IDE надо от панелей (ADR 0028, 0029): новый, удалённый или включённый в
 * проекте коннектор перезапускает процессы этих проектов, перемена внутри сервера - их
 * переподключение (у кого как умеет).
 */
export const connectorLinks = (panels: ProviderPanels) => ({
  serversChanged: (affects: (projectPath: string) => boolean) => {
    for (const id of PROVIDER_IDS) panels.byProvider[id].connectors.serversChanged(affects)
  },
  serverChanged: (serverName: string) => {
    for (const id of PROVIDER_IDS) panels.byProvider[id].connectors.serverChanged(serverName)
  },
})

/**
 * Шлюз коннекторов - процессам панелей: Claude Code получает файл `--mcp-config`, Codex и
 * OpenCode - ключ только в памяти, серверы - флагами и конфигом.
 */
export const attachGateway = (panels: ProviderPanels, connectors: ConnectorsService): void => {
  for (const id of PROVIDER_IDS) panels.byProvider[id].attach(connectors)
}
