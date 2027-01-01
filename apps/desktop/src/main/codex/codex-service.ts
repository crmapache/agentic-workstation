import { homedir } from 'node:os'

import type { CliStatus, ModelInfo, AgentPanelState } from '@shared/conversation'
import type { FeedPatch } from '@shared/conversation-feed'
import { CODEX_CAPABILITIES } from '@shared/panel-capabilities'
import type { PanelPrefs, ConversationCall } from '@shared/panel-prefs'

import type { HarnessRuntime } from '../project-harness/harness-runtime'
import { providerHarness } from '../project-harness/provider-harness'
import type { JsonFile } from '../storage/json-file'
import { draftTitle } from '../agents/conversation/conversation.utils'
import { makeThumbnail } from '../agents/images/thumbnail'
import { AccountFollowers } from '../agents/panel/account-followers'
import type { PanelDriver } from '../agents/panel/agent-panel'
import { AgentPanel } from '../agents/panel/agent-panel'
import type { ConversationOps } from '../agents/panel/panel-actions'
import { applyPrefsPatch } from '../agents/panel/panel-prefs'
import type { StoredPanel } from '../agents/panel/panel-state'
import { panelRules, parseStoredPanel } from '../agents/panel/panel-state'
import type { CodexRunFacts } from '../providers/codex/codex-run-process'
import { withoutRuns } from '../providers/run-stream/run-history'
import { CodexConnectorsBridge } from './codex-connectors-bridge'
import { CODEX_OPS } from './codex-ops'
import { USAGE_MIN_MS, USAGE_NOTICE_MS } from './codex.constants'
import { CodexAccountDesk } from './account/codex-account-desk'
import type { CodexAccounts } from './account/codex-accounts'
import { CodexSharing } from './account/codex-sharing'
import type { CodexTurnsPage } from './catalog/catalog-shapes'
import { CodexCatalog } from './catalog/codex-catalog'
import { eraseCodexThread } from './catalog/thread-erase'
import type { CodexCli } from './cli/codex-locator'
import { locateCodexCli } from './cli/codex-locator'
import { learnSkills } from './conversation/codex-commands'
import { readUserServers } from './conversation/codex-connectors'
import type { CodexHost } from './conversation/codex-conversation'
import { codexDriver } from './conversation/codex-driver'
import { forkSessionFor } from './conversation/codex-fork'
import { codexTitles, saveThreadName } from './conversation/codex-title'
import type { CodexIsolation } from './isolation/codex-isolation'
import { codexIsolationOf } from './isolation/codex-isolation-setup'

export type CodexEvents = {
  onState: (state: AgentPanelState) => void
  onFeed: (patch: FeedPatch) => void
  onCall: (call: ConversationCall) => void
  /** Открыть ссылку в браузере человека (вход через ChatGPT). */
  openUrl: (url: string) => boolean
}

/** Чего у Codex нет и что окну всё равно надо отдать пустым. */
const NO_REFUSALS = { bypass: false, autoModels: [] }

/**
 * Панель Codex (ADR 0083, docs/plan-providers/30-codex.md): разговоры Codex во всех проектах
 * на общем ядре панели. Своё - каталог (модели, кто вошёл, лимиты, история через процесс
 * app-server), состояние в `codex.json`.
 */
export class CodexService extends AgentPanel {
  readonly catalog: CodexCatalog
  /** Коннекторы IDE для процессов разговоров; шлюз ставит attachGateway (provider-panels.ts). */
  readonly connectors = new CodexConnectorsBridge(() => this.runtimes.values())
  private cliStatus: CliStatus = 'unknown'
  private models: ModelInfo[] = []
  private usageAskedAt = 0
  private prefs: PanelPrefs
  private readonly desk: CodexAccountDesk
  private usageTimer: NodeJS.Timeout | null = null
  private readonly accountFollowers = new AccountFollowers()
  /** Общие аккаунты Codex (ADR 0309): чужие по ключам и свои, которыми делятся. */
  readonly sharing: CodexSharing
  /** Каталог журналов этого компьютера: история, имена, прогоны. */
  readonly journals: CodexCatalog
  /** Codex без личного слоя - вкладкам, прогонам и служебным вопросам проекта (ADR 0319). */
  readonly isolation: CodexIsolation
  /** Модели своего аккаунта: в меню могут стоять модели хозяина чужого, а прогоны идут на своём. */
  private ownModels: ModelInfo[] = []

  private constructor(
    stored: StoredPanel,
    file: JsonFile<StoredPanel>,
    private readonly events: CodexEvents,
    private readonly version: string,
    accounts: CodexAccounts,
    /** Данные IDE: в них пустая папка разовых вопросов (имя вкладки, codex-title.ts). */
    readonly place: HarnessRuntime,
  ) {
    super(stored, file, { onState: events.onState, onCall: events.onCall })
    this.prefs = stored.prefs
    // Каталог аккаунта в работе: окружение входа берётся на каждом подъёме процесса.
    this.catalog = new CodexCatalog({
      cli: () => this.locate(),
      remote: () => this.sharing.agent(null),
      version,
      cwd: homedir(),
      onNotification: (method, params) => this.catalogNotice(method, params),
    })
    // Журналы разговоров - у себя и на чужом аккаунте (ADR 0309): история открывается и без хозяина.
    this.journals = this.catalogOf(undefined, () => undefined)

    const settle = () => this.desk.sharedChanged()

    this.sharing = new CodexSharing(accounts, settle, () => this.refresh(), place.dataDir)
    this.desk = new CodexAccountDesk(accounts, {
      catalog: this.catalog,
      catalogFor: (accountId, onNotice) => this.catalogOf(accountId, onNotice),
      openUrl: events.openUrl,
      changed: () => this.scheduleBroadcast(),
      accountChanged: () => this.afterAccountChange(),
      cliFound: () => this.cliStatus === 'found',
      shared: this.sharing.accounts,
    })
    this.isolation = codexIsolationOf(place, version, {
      own: () => accounts.own,
      journals: this.journals,
      catalogOf: (accountId) => this.catalogOf(accountId, () => undefined),
    })
    this.restore(stored)
  }

  static async load(
    file: JsonFile<StoredPanel>,
    events: CodexEvents,
    version: string,
    accounts: CodexAccounts,
    runtime: HarnessRuntime,
  ): Promise<CodexService> {
    const stored = parseStoredPanel(await file.read(), panelRules(CODEX_CAPABILITIES, true))
    const service = new CodexService(stored, file, events, version, accounts, runtime)

    void service.refresh()

    return service
  }

  getState(): AgentPanelState {
    return {
      ...this.coreState(),
      builtinCommands: [],
      models: this.models,
      runModels: this.ownModels,
      cli: this.cliStatus,
      accounts: this.desk.state(),
      prefs: this.prefs,
      refusedModes: NO_REFUSALS,
      capabilities: CODEX_CAPABILITIES,
    }
  }

  setPrefs(patch: unknown): AgentPanelState {
    this.prefs = applyPrefsPatch(this.prefs, patch, CODEX_CAPABILITIES)
    this.persist.changed()

    return this.getState()
  }

  /** Лимиты аккаунтов: в работе - не чаще USAGE_MIN_MS, прочие - разовым каталогом каждого. */
  async refreshUsage(accountIds: readonly string[] = []): Promise<AgentPanelState> {
    const now = Date.now()
    const { current } = this.desk.accounts

    if (this.cliStatus === 'found' && now - this.usageAskedAt >= USAGE_MIN_MS) {
      this.usageAskedAt = now
      this.desk.setUsage(current, await this.catalog.usage())
    }

    if (this.cliStatus === 'found') await this.desk.refreshOthers(accountIds)

    return this.getState()
  }

  async signIn(accountId: string): Promise<AgentPanelState> {
    await this.desk.signIn(accountId)

    return this.getState()
  }

  async cancelSignIn(): Promise<AgentPanelState> {
    await this.desk.cancel()

    return this.getState()
  }

  async checkSignIn(): Promise<AgentPanelState> {
    this.desk.current = await this.catalog.account()

    return this.getState()
  }

  /** Выход из аккаунта строки: вход стирается у Codex (у обычного - и у терминального). */
  async signOut(accountId: string): Promise<AgentPanelState> {
    await this.desk.signOut(accountId)

    return this.getState()
  }

  async addAccount(): Promise<AgentPanelState> {
    await this.desk.add()

    return this.getState()
  }

  async selectAccount(accountId: string): Promise<AgentPanelState> {
    await this.desk.select(accountId)

    return this.getState()
  }

  renameAccount(accountId: string, alias: string): Promise<AgentPanelState> {
    this.desk.accounts.rename(accountId, alias)

    return Promise.resolve(this.getState())
  }

  async forgetAccount(accountId: string): Promise<AgentPanelState> {
    await this.desk.forget(accountId)

    return this.getState()
  }

  /**
   * Лимиты поменялись по ходу работы (`account/rateLimits/updated` - у процесса разговора или
   * каталога): спросить снимок заново, не чаще раза в пару секунд на пачку уведомлений.
   */
  usageChanged(): void {
    this.usageTimer ??= setTimeout(() => {
      this.usageTimer = null
      this.usageAskedAt = 0
      void this.refreshUsage().then(() => this.scheduleBroadcast())
    }, USAGE_NOTICE_MS)
  }

  /** Каталог заново: Codex на месте ли, модели, кто вошёл, лимиты. */
  async refresh(): Promise<void> {
    const cli = await this.locate()

    this.cliStatus = cli ? 'found' : 'missing'
    this.scheduleBroadcast()

    if (!cli) return

    const isShared = this.sharing.isCurrent
    const [models, account, usage, own] = await Promise.all([
      this.catalog.models(),
      this.catalog.account(),
      this.catalog.usage(),
      isShared ? this.journals.models() : null,
    ])

    this.models = models
    this.ownModels = own ?? models
    this.desk.current = account
    this.desk.setUsage(this.desk.accounts.current, usage)
    this.usageAskedAt = Date.now()
    this.scheduleBroadcast()
  }

  override shutdown(): Promise<void> {
    if (this.usageTimer) clearTimeout(this.usageTimer)

    return super.shutdown(
      Promise.all([this.catalog.dispose(), this.journals.dispose(), this.isolation.dispose()]),
    )
  }

  /** Уведомления процесса-каталога: конец входа, смена входа, лимиты. */
  private catalogNotice(method: string, params: unknown): void {
    if (method === 'account/login/completed') this.desk.catalogNotice(method, params)
    else if (method === 'account/updated') void this.refresh()
    else if (method === 'account/rateLimits/updated') this.usageChanged()
  }

  /**
   * Аккаунт в работе сменился или вошёл заново: каталог - новым процессом на его входе, модели
   * и лимиты заново, разговоры - на нём, как освободятся.
   */
  private async afterAccountChange(): Promise<void> {
    this.catalog.reset()
    this.journals.reset()
    this.isolation.reset()
    // Прогоны переезжают сразу, не дожидаясь каталога: свой процесс они поднимают сами.
    this.accountFollowers.tell()
    // До каталога: пока он поднимается, свободная вкладка отдала бы сообщение прежнему аккаунту.
    for (const runtime of this.runtimes.values()) runtime.restartSession()
    await this.refresh()
  }

  /** Каталог аккаунта: Codex с окружением его входа; не назван - свой аккаунт в работе. */
  private catalogOf(
    accountId: string | undefined,
    onNotification: (method: string, params: unknown) => void,
  ): CodexCatalog {
    return new CodexCatalog({
      cli: () => this.locate(accountId ?? this.desk.accounts.own),
      version: this.version,
      cwd: homedir(),
      onNotification,
    })
  }

  protected storedExtras(): Pick<StoredPanel, 'prefs'> {
    return { prefs: this.prefs }
  }

  /** Ходы потока из журнала этого компьютера; копию чужого Codex сначала разбирает. */
  private async turns(threadId: string, cursor: string | null): Promise<CodexTurnsPage> {
    await this.sharing.catchUp(threadId, (id) => this.journals.index(id))

    return this.journals.turns(threadId, cursor)
  }

  /** Что прогонам сценариев и заданий нужно от панели Codex (providers/codex). */
  get forRuns(): CodexRunFacts {
    return {
      cli: (accountId) => this.locate(accountId),
      gateway: (projectPath, ideServers) => this.connectors.configFor(projectPath, ideServers),
      userMcpServers: async () => readUserServers(await this.locate()),
      isolation: this.isolation,
      version: () => this.version,
      models: () => this.ownModels,
      turns: (threadId, cursor) => this.turns(threadId, cursor),
      accounts: this.desk.accounts,
      followAccount: (listener) => this.accountFollowers.add(listener),
    }
  }

  /** Codex на машине - с окружением входа аккаунта (по умолчанию - того, что в работе). */
  private async locate(accountId?: string): Promise<CodexCli | null> {
    const cli = await locateCodexCli()

    return (
      cli && {
        ...cli,
        env: await this.desk.accounts.envFor(accountId ?? this.desk.accounts.current, cli.env),
      }
    )
  }

  protected readonly host: CodexHost = {
    driver: codexDriver(() => this.host),
    cli: () => this.locate(),
    remote: (place) => this.sharing.agent(place),
    guestHarness: (projectPath) => this.sharing.harness(projectPath),
    onFeedPatch: (patch) => this.events.onFeed(patch),
    version: () => this.version,
    model: (id) => this.models.find((model) => (id ? model.value === id : model.isDefault)) ?? null,
    turns: (threadId, cursor) => this.turns(threadId, cursor),
    onUsageChanged: () => this.usageChanged(),
    connectors: (projectPath) => this.connectors.configFor(projectPath),
    // Спрашиваются при каждом запуске: человек мог добавить сервер в терминале.
    userMcpServers: async () => (await readUserServers(await this.locate())) ?? [],
    isolation: () => this.isolation,
    harness: providerHarness('codex', () => this.isolation),
    titles: codexTitles(this),
    onChange: () => this.persist.changed(),
    onCommands: (projectPath, commands) => this.commands.set(projectPath, commands),
    thumbnail: makeThumbnail,
    accountId: () => this.desk.accounts.current,
    onCall: (conversationId, reason, key) => this.calls.add(conversationId, reason, key),
  }

  /** Своё Codex у панели: журналы - через каталог, id потока даёт сервер, форка пока нет. */
  protected readonly driver: PanelDriver = {
    newSessionId: () => '',
    hasJournal: (_projectPath, sessionId) => Promise.resolve(sessionId !== ''),
    journalName: async (projectPath, sessionId) => {
      const thread = await this.journals.thread(sessionId)

      if (!thread || thread.cwd !== projectPath) return undefined

      // Без имени - первое сообщение словами человека, как вкладка назвала бы себя сама: сырое
      // несло бы тег карточки трекера, и имени от модели оно не ровня.
      if (thread.name) return { title: thread.name, source: 'llm' }

      return thread.preview ? { title: draftTitle(thread.preview), source: 'heuristic' } : null
    },
    listHistory: (projectPath, open) =>
      withoutRuns('codex', projectPath, this.journals.history(projectPath, open)),
    forkSession: (source, beforeMessageId) =>
      forkSessionFor(this.runtime(source.id), source, beforeMessageId),
    saveTitle: (runtime, title) => saveThreadName(this.journals, runtime, title),
    // Как у самого Codex в доверенной папке: «Авто» - работа в папке проекта без вопросов.
    defaultMode: () => Promise.resolve('acceptEdits'),
    newTabPrefs: () => Promise.resolve(this.prefs),
    // Вкладку открыли: навыки проекта - в подсказку «/», не дожидаясь первого хода.
    feedLoaded: ({ meta }) => void learnSkills(this, this.commands, meta.projectPath),
    recheckCli: async () => {
      await this.refresh()

      return this.cliStatus === 'found'
    },
    deleteSession: (projectPath, sessionId) =>
      eraseCodexThread(this.journals, projectPath, sessionId),
  }

  /** Своё Codex у действий над разговором: чего Codex не умеет, окно не показывает. */
  protected readonly ops: ConversationOps = CODEX_OPS
}
