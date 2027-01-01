import { join } from 'node:path'

import type { AccountUsage } from '@shared/account-usage'
import type { CliNeed, CliStatus, ModelInfo, AgentPanelState } from '@shared/conversation'
import type { PanelPrefs } from '@shared/panel-prefs'

import { providerHarness } from '../project-harness/provider-harness'
import { JsonFile } from '../storage/json-file'
import { withLocalTime } from '../agents/conversation/local-time-briefing'
import { makeThumbnail } from '../agents/images/thumbnail'
import type { PanelDriver } from '../agents/panel/agent-panel'
import { AgentPanel } from '../agents/panel/agent-panel'
import type { ConversationOps } from '../agents/panel/panel-actions'
import { applyPrefsPatch } from '../agents/panel/panel-prefs'
import type { StoredPanel } from '../agents/panel/panel-state'
import { panelRules, parseStoredPanel } from '../agents/panel/panel-state'
import type { AcpRunHost } from '../providers/acp/acp-run-host'
import { withoutRuns } from '../providers/run-stream/run-history'
import { AcpAccount } from './acp-account'
import type { StoredAcpAccount } from './acp-account'
import type { AcpCli, AcpAgent } from './acp-agent'
import { AcpConnectorsBridge } from './acp-connectors-bridge'
import { acpMenuModels } from './acp-menu'
import { ACP_OPS } from './acp-ops'
import type { AcpPanelEvents, AcpPanelOptions } from './acp-panel.types'
import { AcpSharing } from './acp-sharing'
import { AcpUsage } from './acp-usage'
import { AcpCatalog } from './catalog/acp-catalog'
import type { AcpHost } from './conversation/acp-conversation'
import { acpDriver } from './conversation/acp-driver'
import { forkAcpSession } from './conversation/acp-fork'
import { listedName, withoutPromptTitles } from './conversation/acp-title'
import type { AcpConfigOption } from './protocol/acp-types'

const NO_REFUSALS = { bypass: false, autoModels: [] }

/**
 * Панель агента ACP (ADR 0083, 0092): разговоры Antigravity или Kimi Code во всех проектах на
 * общем ядре панели. Своё - описание агента (`AcpAgent`): CLI, своя папка, режимы, вход. Меню
 * моделей и уровней - из настроек сессии агента (`configOptions`): их приносит пробная сессия
 * каталога при старте и каждая живая сессия.
 */
export class AcpPanel extends AgentPanel {
  /** Коннекторы IDE для процессов разговоров; шлюз ставит attachGateway (provider-panels.ts). */
  readonly connectors = new AcpConnectorsBridge(() => this.runtimes.values())
  readonly catalog: AcpCatalog
  protected readonly host: AcpHost
  private cliStatus: CliStatus = 'unknown'
  /** Чего не хватает найденному CLI (Git Bash у Kimi на Windows) - экрану «не найден». */
  private cliNeed: CliNeed | null = null
  private prefs: PanelPrefs
  /** Настройки сессии агента: модели, уровни размышления, режимы. */
  private config: readonly AcpConfigOption[] = []
  readonly account: AcpAccount
  /** Общие аккаунты агента (ADR 0309): чужие по ключам. */
  readonly sharing: AcpSharing
  /** Лимиты подписки агента - кольцами под полем (у кого драйвер их знает). */
  private readonly usage: AcpUsage

  private constructor(
    stored: StoredPanel,
    file: JsonFile<StoredPanel>,
    private readonly events: AcpPanelEvents,
    private readonly options: AcpPanelOptions,
    account: StoredAcpAccount,
    sharing: AcpSharing,
  ) {
    super(stored, file, { onState: events.onState, onCall: events.onCall })
    this.prefs = stored.prefs
    this.sharing = sharing
    this.catalog = new AcpCatalog({
      agent: options.agent,
      cli: () => this.cli(),
      scratch: join(options.root, 'scratch'),
      version: options.version,
    })
    this.account = new AcpAccount(
      options.agent,
      () => this.cli(),
      this.catalog,
      account,
      () => {
        options.accountFile
          .write(this.account.saved)
          .catch((error: unknown) => console.warn('[acp] вход агента не записался:', error))
        this.scheduleBroadcast()
      },
      () => {
        void this.refresh()
        // Сообщения, вставшие в очередь из-за входа, уходят сами, как только вошли.
        for (const runtime of this.runtimes.values()) {
          if (!runtime.turnActive && runtime.meta.queue.length > 0) void runtime.outbox.release()
        }
      },
    )
    this.usage = new AcpUsage(
      options.agent,
      new JsonFile<AccountUsage | null>(join(options.root, 'usage.json')),
      () => this.scheduleBroadcast(),
    )
    // Описание агента нужно хозяину разговоров сразу: собирается после параметров конструктора.
    const { agent } = options

    this.host = {
      agentFor: (runtime) => (sharing.accountOf(runtime) ? sharing.agent : agent),
      driver: acpDriver(() => this.host),
      cli: () => this.cli(),
      onFeedPatch: (patch) => this.events.onFeed(patch),
      connectors: (projectPath) => this.connectors.serversFor(projectPath),
      remote: (runtime) => sharing.remote(runtime),
      replay: (sessionId, projectPath) =>
        this.placeOf(sessionId, projectPath).replay(sessionId, projectPath),
      onSetup: (setup, accountId) => {
        // Меню моделей - аккаунта в работе: разговор на другом его не меняет.
        if (setup.configOptions && accountId === sharing.current) {
          this.noteConfig(setup.configOptions)
        }
        if (setup.sessionId && !accountId) this.account.noteSetup(setup)
      },
      onBorn: (sessionId, accountId) => sharing.notePlace(sessionId, accountId),
      onSignedOut: (accountId) => {
        if (!accountId) this.account.noteSignedOut()
      },
      onAgentCommands: (projectPath, commands) => this.commands.set(projectPath, commands),
      // Пояс человека - заново на каждую сессию: смещение берётся на её начало.
      instructions: () => withLocalTime(this.options.agent.briefing),
      version: this.options.version,
      onChange: () => this.persist.changed(),
      onCommands: (projectPath, commands) => this.commands.set(projectPath, commands),
      thumbnail: makeThumbnail,
      accountId: (runtime) => sharing.accountOf(runtime),
      harness: providerHarness(agent.provider, () => options.harness),
      onCall: (conversationId, reason, key) => {
        this.calls.add(conversationId, reason, key)
        // Ход кончился (сам или отказом): расход изменился, лимит мог кончиться на нём.
        if (reason === 'turnDone' || reason === 'error') this.usage.afterTurn()
      },
    }
    this.restore(stored)
  }

  static async load(
    file: JsonFile<StoredPanel>,
    events: AcpPanelEvents,
    options: AcpPanelOptions,
  ): Promise<AcpPanel> {
    const parsed = parseStoredPanel(await file.read(), panelRules(options.capabilities, true))
    const stored = options.agent.title ? withoutPromptTitles(parsed) : parsed

    // Без указаний агент всё равно работает: сбой записи - в журнал, а не отказ панели.
    await options.agent.prepare?.().catch((error: unknown) => {
      console.warn(`[${options.agent.tag}] указания IDE не записаны:`, error)
    })
    const saved = await options.accountFile.read()
    const email =
      typeof saved === 'object' &&
      saved !== null &&
      typeof (saved as StoredAcpAccount).email === 'string'
        ? (saved as StoredAcpAccount).email
        : ''
    let panel: AcpPanel | null = null
    const sharing = await AcpSharing.load({
      agent: options.agent,
      root: options.root,
      version: options.version,
      cli: () => options.agent.locate(),
      file: new JsonFile(join(options.root, 'shared-accounts.json')),
      briefing: () => withLocalTime(options.agent.briefing),
      switched: () => panel?.accountSwitched(),
      changedView: () => panel?.scheduleBroadcast(),
    })

    panel = new AcpPanel(stored, file, events, options, { email }, sharing)

    void panel.refresh()

    return panel
  }

  get agent(): AcpAgent {
    return this.options.agent
  }

  getState(): AgentPanelState {
    return {
      ...this.coreState(),
      builtinCommands: [],
      models: this.menuModels(),
      // На чужом аккаунте CLI стоит у хозяина: своего может и не быть.
      cli: this.sharing.current ? 'found' : this.cliStatus,
      ...(this.cliNeed ? { cliNeed: this.cliNeed } : {}),
      accounts: this.sharing.accountsWith({ ...this.account.state(), usage: this.usage.view() }),
      prefs: this.prefs,
      refusedModes: NO_REFUSALS,
      capabilities: this.options.capabilities,
    }
  }

  setPrefs(patch: unknown): AgentPanelState {
    this.prefs = applyPrefsPatch(this.prefs, patch, this.options.capabilities)
    this.persist.changed()

    return this.getState()
  }

  async refreshUsage(): Promise<AgentPanelState> {
    await this.usage.refresh()

    return this.getState()
  }

  // Вход у агента ACP один (accounts: 'acp'): войти, отменить, проверить, выйти и код со страницы.
  signIn = async (): Promise<AgentPanelState> => {
    await this.account.signIn()

    return this.getState()
  }

  cancelSignIn = (): Promise<AgentPanelState> => {
    this.account.cancel()

    return Promise.resolve(this.getState())
  }

  checkSignIn = async (): Promise<AgentPanelState> => {
    await this.account.check()

    return this.getState()
  }

  signOut = async (): Promise<AgentPanelState> => {
    await this.account.signOut()
    if (this.account.isSignedOut) this.usage.forget()

    return this.getState()
  }

  override submitSignInCode(code: string): Promise<AgentPanelState> {
    this.account.submitCode(code)

    return Promise.resolve(this.getState())
  }

  // Свой аккаунт у агента ACP один (ADR 0092), выбирают между ним и чужими по ключам (ADR 0309).
  addAccount = (): Promise<AgentPanelState> => Promise.resolve(this.getState())
  selectAccount = (accountId: string): Promise<AgentPanelState> => {
    this.sharing.select(accountId)

    return Promise.resolve(this.getState())
  }
  renameAccount = (): Promise<AgentPanelState> => Promise.resolve(this.getState())
  forgetAccount = (): Promise<AgentPanelState> => Promise.resolve(this.getState())

  /**
   * CLI агента на месте ли; нашёлся - пробная сессия: меню моделей и вошёл ли (без входа
   * агент отказывает уже на `session/new`).
   */
  async refresh(): Promise<void> {
    if (this.sharing.current) {
      const config = await this.sharing.config()

      return config ? this.noteConfig(config) : undefined
    }

    const cli = await this.cli()

    this.cliNeed = cli ? null : ((await this.options.agent.needs?.()) ?? null)
    this.cliStatus = cli ? 'found' : 'missing'
    this.scheduleBroadcast()

    if (!cli) return

    const probe = await this.catalog.probe()

    if (probe.signedOut) this.account.noteSignedOut()
    if (probe.setup) {
      if (probe.setup.configOptions) this.noteConfig(probe.setup.configOptions)
      this.account.noteSetup(probe.setup)
    }
  }

  /**
   * Что прогонам без вкладки (сценарии, задания, коннектор от ИИ) нужно от панели: агент, его
   * CLI, коннекторы IDE процессу прогона и отказ без входа - кнопке входа панели (ADR 0085).
   */
  runHost(journalDir: string, label: string): AcpRunHost {
    return {
      agent: this.options.agent,
      label,
      cli: () => this.cli(),
      connectors: (projectPath, ideServers, only) =>
        this.connectors.serversFor(projectPath, ideServers, only),
      signedOut: () => this.account.noteSignedOut(),
      version: this.options.version,
      journalDir,
    }
  }

  override shutdown(): Promise<void> {
    this.account.dispose()

    return super.shutdown(Promise.all([this.catalog.dispose(), this.sharing.dispose()]))
  }

  protected storedExtras(): Pick<StoredPanel, 'prefs'> {
    return { prefs: this.prefs }
  }

  /**
   * Аккаунт в работе сменился: меню моделей - его, и новые разговоры - на нём. Начатые остаются там, где
   * живут: журнал у агента ACP не перевезти, и на другом аккаунте разговор начался бы с нуля.
   */
  accountSwitched(): void {
    this.config = []
    this.scheduleBroadcast()
    void this.refresh()
  }

  /** Каталог, который знает разговор: свой или хозяина, у которого разговор живёт. */
  private placeOf(sessionId: string, projectPath: string): AcpCatalog {
    return this.sharing.catalogFor(sessionId, projectPath) ?? this.catalog
  }

  private cli(): Promise<AcpCli | null> {
    return this.options.agent.locate()
  }

  /** Настройки сессии от агента - меню панели; рассылка, только если меню правда другое. */
  private noteConfig(options: readonly AcpConfigOption[]): void {
    const before = JSON.stringify(this.menuModels())

    this.config = options

    if (JSON.stringify(this.menuModels()) !== before) this.scheduleBroadcast()
  }

  private menuModels(): ModelInfo[] {
    return acpMenuModels(this.options.agent, this.config)
  }

  /** Своё ACP у панели: id сессии даёт агент; история и повтор - процессом-каталогом. */
  protected readonly driver: PanelDriver = {
    newSessionId: () => '',
    hasJournal: (_projectPath, sessionId) => Promise.resolve(sessionId !== ''),
    journalName: async (projectPath, sessionId) => {
      const entry = await this.placeOf(sessionId, projectPath).find(projectPath, sessionId)

      if (!entry) return undefined

      return entry.title ? listedName(entry.title) : null
    },
    listHistory: (projectPath, open) =>
      withoutRuns(
        this.options.agent.provider,
        projectPath,
        this.sharing.historyWith(this.catalog, projectPath, open),
      ),
    // Форк - только целиком и только у агента, который его объявил (acp-fork.ts).
    forkSession: async (source, beforeMessageId) => {
      const fork = await forkAcpSession(
        this.runtime(source.id),
        source,
        beforeMessageId,
        (sessionId, projectPath) =>
          this.placeOf(sessionId, projectPath).fork(sessionId, projectPath),
      )

      this.sharing.inheritPlace(source.sessionId, fork.sessionId)

      return fork
    },
    // Переименовать разговор у агента ACP нечем: имя живёт во вкладке IDE.
    saveTitle: () => Promise.resolve(),
    defaultMode: () => Promise.resolve('default'),
    newTabPrefs: () => Promise.resolve(this.prefs),
    feedLoaded: () => undefined,
    recheckCli: async () => {
      await this.refresh()

      return this.cliStatus === 'found'
    },
    deleteSession: (projectPath, sessionId) =>
      this.placeOf(sessionId, projectPath).erase(sessionId),
  }

  /** Своё ACP у действий над разговором: чего агент не умеет, окно не показывает. */
  protected readonly ops: ConversationOps = ACP_OPS
}
