import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

import type { AgentPanelState } from '@shared/conversation'
import type { FeedPatch, FleetTranscript } from '@shared/conversation-feed'
import { CLAUDE_CAPABILITIES } from '@shared/panel-capabilities'
import type { ConversationCall } from '@shared/panel-prefs'

import type { HarnessRuntime } from '../project-harness/harness-runtime'
import { providerHarness } from '../project-harness/provider-harness'
import type { JsonFile } from '../storage/json-file'
import { makeThumbnail } from '../agents/images/thumbnail'
import type { PanelDriver } from '../agents/panel/agent-panel'
import { AgentPanel } from '../agents/panel/agent-panel'
import type { ConversationOps } from '../agents/panel/panel-actions'
import type { StoredPanel } from '../agents/panel/panel-state'
import { panelRules, parseStoredPanel } from '../agents/panel/panel-state'
import { ConnectorsBridge } from './connectors-bridge'
import { forkOriginFor } from './fork-origin'
import { AccountService } from './accounts/account-service'
import type { StoredAccounts } from './accounts/account-store'
import { ClaudeSharing } from './accounts/claude-sharing'
import { CliAccess } from './cli/cli-access'
import type { CliProcess } from './cli/cli-process'
import type { CommandShelf } from './composer/command-scan'
import { commandShelves, isolatedShelves } from './composer/command-shelves'
import { ComposerTools } from './composer/composer-tools'
import { claudeOf } from './conversation/claude-conversation'
import type { ClaudeHost } from './conversation/claude-conversation'
import { claudeDriver } from './conversation/claude-driver'
import { applyReplayFacts } from './conversation/replay-facts'
import { answerReopened } from './conversation/replay-facts'
import { rewind, previewRewind } from './conversation/rewind'
import { loadFleetTranscript } from './feed/fleet-files'
import { eraseClaudeSession } from './history/session-erase'
import { listHistory, transcriptName } from './history/transcript-files'
import { claudeHome, findTranscript } from './history/transcript-paths'
import { readTranscriptImage } from './images/transcript-images'
import { ClaudeIsolation } from './isolation/claude-isolation'
import { PanelDesk } from './panel/panel-desk'
import { PanelSettings } from './settings/panel-settings'
import { writeOwnTitle } from './tabs/tab-rename'
import { PluginTools } from './tools/plugin-tools'
import type { ToolsHost } from './tools/tools-host'
import { TodayTokens } from './usage/today-tokens'
import { UsageService } from './usage/usage-service'

export type ClaudeEvents = {
  onState: (state: AgentPanelState) => void
  onFeed: (patch: FeedPatch) => void
  /** Открыть файл программой по умолчанию (скрипт входа в аккаунт - в Терминале). */
  openPath: (path: string) => Promise<string>
  /**
   * Разговор позвал человека - любым поводом, и выключенным в звуках: что из этого дойдёт до
   * окна (звук, свет вкладки), решают звуки IDE, телефону - все.
   */
  onCall: (call: ConversationCall) => void
}

/** Где на диске аккаунты Claude: реестр и папка их хранилищ входа. */
export type AccountPlaces = { file: JsonFile<StoredAccounts>; dir: string }

/**
 * Разговоры с Claude Code во всех проектах. Единственный владелец этого состояния
 * (ADR 0003, 0009): держит вкладки, пишет их на диск, рассылает окну состояние и
 * изменения лент. Вкладки привязаны к папке проекта, а не к id вкладки проекта: id
 * новый при каждом открытии, а разговоры должны вернуться вместе с папкой.
 */
export class ClaudeService extends AgentPanel {
  /** Служебное поверх разговоров: /btw, моды, модель, продолжения, переезд аккаунта (panel/). */
  readonly panel = new PanelDesk(this, (path) => this.events.openPath(path))
  /** Плагины и маркетплейсы. */
  readonly plugins = new PluginTools(this.toolsHost())
  /** Инструменты поля ввода: команды с диска, вложения. */
  readonly composer = new ComposerTools((projectPath) => this.shelves(projectPath))
  /** Коннекторы IDE в процессах разговоров: файл серверов шлюза, перезапуск, переподключение. */
  readonly connectors = new ConnectorsBridge(() => this.runtimes.values())
  /** Номер последнего выбора аккаунта: выбор, который ждал каталог, не перебивает следующий. */
  private selecting = 0
  /** Общие аккаунты Claude (ADR 0309): чужие по ключам и свои, которыми делятся. */
  readonly sharing: ClaudeSharing
  readonly cli = new CliAccess(
    () => this.scheduleBroadcast(),
    (cli) => ({ ...cli, env: this.accounts.envFor(cli.env) }),
  )
  /** Настройки панели и то, что за ними: источники слоёв, `/config` (settings/). */
  readonly settings = new PanelSettings(
    this.toolsHost(),
    () => this.persist.changed(),
    (projectPath) => this.isolation.isIsolated(projectPath),
  )
  /** Счётчик «tok» у поля: токены за сегодня по всем проектам машины. */
  readonly todayTokens = new TodayTokens(async () => join(await claudeHome(), 'projects'))

  private constructor(
    stored: StoredPanel,
    file: JsonFile<StoredPanel>,
    private readonly events: ClaudeEvents,
    readonly accounts: AccountService,
    readonly usage: UsageService,
    /** Харнес процессов: чаты, сценарии и задания берут его отсюда (ADR 0319). */
    readonly isolation: ClaudeIsolation,
  ) {
    super(stored, file, { onState: events.onState, onCall: events.onCall })
    this.settings.prefs = stored.prefs
    this.sharing = new ClaudeSharing(
      accounts,
      () => this.cli.locate(),
      () => this.scheduleBroadcast(),
    )
    this.restore(stored)
  }

  static async load(
    file: JsonFile<StoredPanel>,
    events: ClaudeEvents,
    places: AccountPlaces,
    runtime: HarnessRuntime,
  ): Promise<ClaudeService> {
    // Аккаунтам и расходу нужен сервис (CLI, рассылка, разговоры), сервису - они: связь
    // через замыкания.
    let service: ClaudeService | null = null
    const cli = () => service?.cli.locate() ?? Promise.resolve(null)
    const usage = new UsageService({
      cli,
      drawerOf: (id) => accounts.drawerFor(id),
      liveProcess: (id) => service?.liveProcess(id) ?? null,
      dir: places.dir,
      onChange: () => service?.scheduleBroadcast(),
    })
    const accounts = await AccountService.load(places.file, places.dir, {
      cli,
      openPath: events.openPath,
      onChange: () => service?.scheduleBroadcast(),
      onCurrentChanged: () => service?.panel.accountChanged(),
      onForgotten: (id) => void usage.forget(id),
      onParted: (id, left) => {
        // Под этим id копились цифры обоих: чужие показывались бы как свои.
        void usage.forget(id)
        service?.panel.accountParted(id, left)
      },
    })

    const stored = parseStoredPanel(await file.read(), panelRules(CLAUDE_CAPABILITIES, false))

    const isolation = new ClaudeIsolation(runtime)

    service = new ClaudeService(stored, file, events, accounts, usage, isolation)
    void service.panel.start()

    return service
  }

  getState(): AgentPanelState {
    return {
      ...this.coreState(),
      builtinCommands: this.cli.commands,
      models: this.cli.models,
      cli: this.cli.status,
      accounts: { ...this.accounts.view, usage: this.usage.view, ...this.panel.accountFacts() },
      prefs: this.settings.prefs,
      ignoresContextWindow: this.cli.ignoresContextWindow,
      refusedModes: this.panel.refusedModes,
      capabilities: CLAUDE_CAPABILITIES,
    }
  }

  /**
   * Окно контекста, с которым IDE поднимает Claude Code для работы (ADR 0267): чаты, сценарии,
   * задания, разговор о коннекторе. null - не выбрано или этот CLI флага не знает.
   */
  get contextWindow(): number | null {
    return this.cli.ignoresContextWindow ? null : this.settings.prefs.contextWindow
  }

  /** Настройки панели: патч поверх текущих, негодное поле - отказ целиком. */
  setPrefs(patch: unknown): AgentPanelState {
    const before = this.contextWindow

    this.settings.apply(patch)

    if (this.contextWindow !== before) this.panel.contextWindowChanged()

    return this.getState()
  }

  async signIn(accountId: string): Promise<AgentPanelState> {
    await this.accounts.signInAgain(accountId)

    return this.getState()
  }

  async cancelSignIn(): Promise<AgentPanelState> {
    await this.accounts.cancelSignIn()

    return this.getState()
  }

  async checkSignIn(): Promise<AgentPanelState> {
    await this.accounts.checkCurrent()

    return this.getState()
  }

  /**
   * Выход из обычного входа - и переход на соседний вошедший аккаунт, если он есть. Выйти
   * можно только из него: у добавленных аккаунтов вместо выхода - «забыть».
   */
  async signOut(accountId: string): Promise<AgentPanelState> {
    if (accountId === '') await this.panel.logout()

    return this.getState()
  }

  async addAccount(): Promise<AgentPanelState> {
    await this.accounts.add()

    return this.getState()
  }

  /**
   * Обновить аккаунты - одно действие окна и телефона: проверка входа, а в фоне обслуживание
   * (проба «умеет ли CLI два входа», переписывание и склейка - не чаще раза в 10 минут) и
   * каталоги моделей вошедших: переезд на аккаунт поднимет процесс на модели, которую тот может.
   */
  async refreshAccounts(): Promise<AgentPanelState> {
    await this.accounts.refresh()
    void this.panel.upkeep.run()
    void this.panel.accountModels.learnAll()

    return this.getState()
  }

  /**
   * Выбор аккаунта - окна и телефона. Каталог нового - до переезда вкладок (account-models.ts).
   * Сигнал о смене даёт сам выбор; по уже текущему его нет, а переводит он всё равно: вкладка
   * могла отстать на старом входе.
   */
  async selectAccount(accountId: string): Promise<AgentPanelState> {
    const turn = ++this.selecting

    await this.panel.accountModels.learnBeforeSwitch(accountId)

    // Пока ждали каталог, выбрали другой аккаунт (окно, телефон): побеждает последний выбор.
    if (turn !== this.selecting) return this.getState()

    const same = accountId === this.accounts.current

    this.accounts.select(accountId)
    if (same) this.panel.accountChanged()

    return this.getState()
  }

  renameAccount(accountId: string, alias: string): Promise<AgentPanelState> {
    this.accounts.rename(accountId, alias)

    return Promise.resolve(this.getState())
  }

  async forgetAccount(accountId: string): Promise<AgentPanelState> {
    await this.accounts.forget(accountId)

    return this.getState()
  }

  async refreshUsage(accountIds: readonly string[]): Promise<AgentPanelState> {
    await this.usage.refresh(accountIds)

    return this.getState()
  }

  /** Выход из IDE: сверх общего - процессы аккаунтов (вход, вопросы расхода). */
  override shutdown(): Promise<void> {
    return super.shutdown(this.accounts.dispose())
  }

  protected storedExtras(): Pick<StoredPanel, 'prefs'> {
    return { prefs: this.settings.prefs }
  }

  /** Своё Claude у действий над разговором: транскрипт, копии файлов CLI, его управляющие запросы. */
  protected readonly ops: ConversationOps = {
    stopped: (conversationId) => this.panel.carryOn.cancel(conversationId),
    answerReopened: (runtime, requestId, response) => answerReopened(runtime, requestId, response),
    // Судьба выбора модели, быстрый режим без модели, которая его умеет, память аккаунта.
    options: (runtime, options) => this.panel.options(runtime, options),
    sessionInfo: (runtime) => {
      const { feed } = claudeOf(runtime)

      feed.builder.addNotice('session', runtime.meta.sessionId)
      feed.flush()
    },
    revertChanges: (runtime, turnId, path, restore) =>
      claudeOf(runtime).turnRevert.apply(turnId, path, restore),
    stopTask: (runtime, taskId) => {
      claudeOf(runtime)
        .process?.control({ subtype: 'stop_task', task_id: taskId })
        .catch((error: unknown) => console.warn('[claude] задача не остановилась:', taskId, error))
    },
    // Картинка - из транскрипта разговора, у нерождённого форка - из источника.
    getImage: async (runtime, messageId, index) => {
      const { projectPath, sessionId, fork } = runtime.meta
      const file =
        (await findTranscript(projectPath, sessionId)) ??
        (fork ? await findTranscript(projectPath, fork.sourceSessionId) : null)

      return file ? readTranscriptImage(file, messageId, index) : null
    },
    previewRewind: (runtime, messageId) => previewRewind(runtime, messageId),
    rewind: (runtime, messageId, scope) => rewind(runtime, messageId, scope),
  }

  /** Разговор агента флота с диска: в папке этого разговора, потом источника форка и прочих. */
  readFleetAgent(conversationId: string, agentId: string): Promise<FleetTranscript> {
    const { projectPath, sessionId, fork } = this.runtime(conversationId).meta
    const sessions = fork ? [sessionId, fork.sourceSessionId] : [sessionId]

    return loadFleetTranscript(projectPath, sessions, agentId)
  }

  /** Своё Claude у панели: транскрипты, форк по строке транскрипта, режим по настройкам CLI. */
  protected readonly driver: PanelDriver = {
    newSessionId: () => randomUUID(),
    hasJournal: async (projectPath, sessionId) =>
      (await findTranscript(projectPath, sessionId)) !== null,
    journalName: async (projectPath, sessionId) => {
      const file = await findTranscript(projectPath, sessionId)

      return file ? transcriptName(file) : undefined
    },
    listHistory: (projectPath, open) => listHistory(projectPath, open),
    forkSession: async (source, beforeMessageId) => ({
      sessionId: randomUUID(),
      origin: await forkOriginFor(source, beforeMessageId),
    }),
    saveTitle: (runtime, title) => writeOwnTitle(runtime, title),
    defaultMode: (projectPath) => this.settings.defaultMode(projectPath),
    // Закреплённый режим - если проект его допускает (bypass может быть запрещён).
    newTabPrefs: async (projectPath) => ({
      ...this.panel.newTabPrefs(this.settings.prefs),
      newTabMode: await this.settings.pinnedMode(projectPath),
    }),
    feedLoaded: (runtime) => applyReplayFacts(runtime),
    recheckCli: async () => (await this.cli.recheck()) !== null,
    deleteSession: (projectPath, sessionId) => eraseClaudeSession(projectPath, sessionId),
    forgetConversation: (conversationId) => {
      this.panel.aside.forget(conversationId)
      this.panel.carryOn.forget(conversationId)
    },
  }

  protected readonly host: ClaudeHost = {
    driver: claudeDriver(() => this.host),
    // Разговоры идут на выбранном аккаунте: его хранилище входа - в окружении CLI.
    cli: () => this.cli.onAccount(),
    onChange: () => this.persist.changed(),
    onFeedPatch: (patch) => this.events.onFeed(patch),
    onCommands: (projectPath, commands) => this.commands.set(projectPath, commands),
    onModels: (models) => this.cli.setModels(models),
    // Имена из init - без пояснений: их дают свои команды CLI и прошлый список проекта.
    knownCommands: (projectPath) => [...this.cli.commands, ...this.commands.of(projectPath)],
    thumbnail: makeThumbnail,
    accountId: () => this.accounts.current,
    onUsageHint: (runtime, event) => {
      const { process } = claudeOf(runtime)

      if (event) this.usage.noteLimitEvent(runtime.accountId, event)
      if (process?.isAlive) this.usage.fromProcess(runtime.accountId, process)
    },
    onCall: (conversationId, reason, key) => this.calls.add(conversationId, reason, key),
    mcpConfig: (projectPath) => this.connectors.configFor(projectPath),
    remote: (runtime) => this.sharing.remote(runtime, this.contextWindow),
    prepareHarness: (request) => this.isolation.prepare(request),
    harness: providerHarness('claude', () => this.isolation),
    contextWindow: () => this.contextWindow,
    panel: this.panel,
  }

  /** Живой процесс разговора на аккаунте: расход у него свежий и бесплатный. */
  private liveProcess(accountId: string): CliProcess | null {
    const runtime = [...this.runtimes.values()].find(
      (item) => claudeOf(item).process?.isAlive && item.accountId === accountId,
    )

    return runtime ? claudeOf(runtime).process : null
  }

  /** Полки команд проекта: без личного слоя - только его и скиллы IDE (ADR 0319). */
  async shelves(projectPath: string): Promise<CommandShelf[]> {
    return this.isolation.isIsolated(projectPath)
      ? isolatedShelves(projectPath, this.isolation.skillsDir)
      : commandShelves(projectPath, await claudeHome())
  }

  /** Что нужно экранам плагинов и /config: CLI выбранного аккаунта, разговоры. */
  private toolsHost(): ToolsHost {
    return {
      runtime: (conversationId) => this.runtime(conversationId),
      runtimes: () => [...this.runtimes.values()],
      cli: () => this.host.cli(),
      isIsolated: (projectPath) => this.isolation.isIsolated(projectPath),
      onCommands: (projectPath, commands) => this.host.onCommands(projectPath, commands),
    }
  }
}
