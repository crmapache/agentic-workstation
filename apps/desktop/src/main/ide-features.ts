import type { BrowserWindow } from 'electron'

import type { AgentPanelState } from '@shared/conversation'
import type { FeedPatch } from '@shared/conversation-feed'
import type { ConversationCall } from '@shared/panel-prefs'
import type { ProviderId } from '@shared/providers'
import { SECOND_MS } from '@shared/time-units'
import { isWalkthroughReady } from '@shared/walkthrough'

import { eraseChatTraces } from './chat-traces'
import { startServiceDesks } from './service-desks'
import type { CalendarRuntime } from './calendar/calendar-setup'
import { startCalendar } from './calendar/calendar-setup'
import type { ClaudeService } from './claude/claude-service'
import type { CloudRuntime } from './cloud/cloud-setup'
import { startCloud } from './cloud/cloud-setup'
import { wireComputerChats } from './computer/computer-chats'
import type { ConnectorsService } from './connectors/connectors-service'
import type { DefinitionService } from './definitions/definition-service'
import { createEditorServices } from './definitions/definition-setup'
import type { GitStatusService } from './git/git-status-service'
import type { HarnessService } from './harness/harness-service'
import { IdePrefsService } from './ide-prefs/ide-prefs-service'
import type { InboxLink } from './inbox/inbox-agent'
import { inboxCards } from './inbox/inbox-cards'
import type { InboxService } from './inbox/inbox-service'
import { broadcast } from './ipc/broadcast'
import type { MemorySaverService } from './memory-saver/memory-saver-service'
import { ProviderWatch } from './providers/provider-registry'
import type { ScenarioProvider } from './providers/scenario-provider'
import { wireDesk, gitSources } from './remote/desk-sources'
import { panelsPort } from './remote/panel-ports'
import type { RemoteService } from './remote/remote-service'
import { startRemote, inboxSources, planningSources } from './remote/remote-setup'
import type { ScenarioService } from './scenarios/scenario-service'
import type { ScenarioTaps } from './scenarios/scenarios-setup'
import { startScenarios } from './scenarios/scenarios-setup'
import { wireSecretCapsule } from './secrets/secret-capsule'
import type { SecretsRuntime } from './secrets/secrets-setup'
import { startSecrets } from './secrets/secrets-setup'
import type { ServiceAiService } from './service-ai/service-ai-service'
import type { Statistics } from './statistics/statistics-wiring'
import { startStatistics } from './statistics/statistics-wiring'
import type { TaskService } from './tasks/task-service'
import type { TaskWritings } from './tasks/task-writings'
import { startTasks } from './tasks/tasks-setup'
import type { TrackerRuntime } from './tracker/tracker-setup'
import { startTracker } from './tracker/tracker-setup'
import type { UpdateService } from './updates/update-service'
import type { VoiceRuntime } from './voice/voice-setup'
import { startVoice } from './voice/voice-setup'
import { wireWalkthrough } from './walkthrough/walkthrough-wiring'
import type { WorkspaceService } from './workspace/workspace-service'
import { workstationPorts } from './workstation/workstation-ports'
import type { PanelRegistry } from './agents/panel/panel-registry'
import { latestSaying } from './claude/feed/latest-saying'
import { latestStep } from './claude/feed/latest-step'
import type { SearchDesk } from './claude/search/search-desk'
import type { CommitPushDesk } from './git/commit-push/commit-push'
import type { InboxPort, TasksPort, PlanningPort } from './remote/bridge/bridge-ports'
import type { DeskPort } from './remote/bridge/desk-ports'

/** Сколько выход из IDE ждёт возможности IDE поверх провайдеров. */
const FEATURES_SHUTDOWN_MAX_MS = 10 * SECOND_MS

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const warnShutdown = (error: unknown) =>
  console.warn('[app] возможность IDE не остановилась:', error)

export type IdeFeatures = {
  scenarios: ScenarioService
  statistics: Statistics
  remote: RemoteService
  /** Задания по расписанию и уведомления IDE (ADR 0069). */
  tasks: TaskService
  inbox: InboxService
  /** ИИ пишет задание из слов человека в фоне (ADR 0213). */
  taskWritings: TaskWritings
  /**
   * «Где определено» для редактора (ADR 0061). Процесс с компилятором TypeScript поднимется первым
   * ⌘ + наведением в коде, а не со стартом IDE.
   */
  definitions: DefinitionService
  memorySaver: MemorySaverService
  /** Общие настройки IDE (Settings): сворачивание вставки, кто пишет сообщение коммита. */
  idePrefs: IdePrefsService
  /** Кнопка Commit and push в шапке: сообщение от ИИ, коммит и push. */
  commitPush: CommitPushDesk
  /** Состояние панели любого провайдера: список провайдеров, статистика, Remote Control. */
  observeState: (provider: ProviderId, state: AgentPanelState) => void
  /**
   * Живая заплатка ленты разговора любой панели: Remote Control (телефонам, которые смотрят
   * разговор) и капсула Computer.
   */
  observeFeed: (patch: FeedPatch) => void
  /** Разговор любой панели позвал человека: Remote Control будит телефон не на связи. */
  observeCall: (call: ConversationCall) => void
  /** Проекты открыли или закрыли. */
  projectsChanged: () => void
  /** Трекер задач (ADR 0101) с облаком (ADR 0102) и карточками в очередях сценариев. */
  tracker: TrackerRuntime
  /** Облако IDE (ADR 0102, 0208): трекер и хранилище одним аккаунтом. */
  cloud: CloudRuntime
  /** Голосовой режим (ADR 0104): звонок из панели и с телефона. */
  voice: VoiceRuntime
  /** Календарь звонков (ADR 0114): источники, синк, накладки. */
  calendar: CalendarRuntime
  /** Хранилище секретов (ADR 0168): записи проектов, доступ ИИ по ссылкам. */
  secrets: SecretsRuntime
  /** Харнесс провайдеров (ADR 0185): скан с диска и карточки от служебного ИИ. */
  harness: HarnessService
  /** Выход из IDE: связь с телефонами гаснет, прогоны пишутся остановленными, база закрывается. */
  shutdown: () => Promise<void>
}

/**
 * Возможности уровня IDE поверх провайдеров: сценарии (ADR 0039), статистика и Remote Control
 * (ADR 0041), задания и уведомления (ADR 0069), переход к определению в редакторе (ADR 0061).
 * Статистика слушает сценарии (итоги прогонов), Remote Control - сценарии и разговоры, поэтому
 * оба поднимаются после сценариев; задания пишут свои сессии в статистику - после неё.
 */
export const startIdeFeatures = async (setup: {
  claude: ClaudeService
  /** Панели всех провайдеров: задания, уведомления и сценарии ведут разговоры любой из них. */
  panels: PanelRegistry
  /** Провайдер служебной работы IDE (Settings → AI). */
  serviceAi: ServiceAiService
  /** Исполнители провайдеров без вкладки (run-providers.ts): сценарии и задания. */
  runners: ReadonlyMap<ProviderId, ScenarioProvider>
  workspace: WorkspaceService
  /** Поиск по разговорам и коннекторы - телефону Remote Control (чтение и переподключение). */
  search: SearchDesk
  connectors: ConnectorsService
  dataDir: string
  version: string
  getWindow: () => BrowserWindow | null
  /** Все звуки IDE выключены: уведомления ОС сценариев и заданий - без звука. */
  silent: () => boolean
  /** Связь коннектора уведомлений: в неё встанут уведомления IDE (ADR 0069). */
  inboxLink: InboxLink
  /** Самообновление: коннектор IDE проверяет выпуск по просьбе /build (ADR 0182). */
  updates: UpdateService
  /** Статус git открытых проектов: изменения проекта телефону (ADR 0261). */
  gitStatus: GitStatusService
}): Promise<IdeFeatures> => {
  const { workspace, claude } = setup
  const taps: ScenarioTaps = { onQueues: () => undefined, onRun: () => undefined }
  // Прогоны заданий телефону: задания встают позже Remote Control, ручка заполняется после них.
  const taskRuns: TasksPort = { runs: () => [] }
  const { runners } = setup
  // Общие настройки IDE и Commit and push: сообщение коммита пишет цепочка из Settings → Git.
  const idePrefs = await IdePrefsService.open(setup.dataDir)
  const { computer } = setup.connectors
  const { walkthrough } = computer
  const isReady = (path: string) => isWalkthroughReady(setup.connectors.getState().connectors, path)
  const voice = await startVoice({
    dataDir: setup.dataDir,
    workspace,
    panels: () => panelsPort(claude, setup.panels).list(),
    walkthrough: {
      isReady,
      started: (conversationId) => walkthrough.started(conversationId),
      viewed: (call) => walkthrough.viewed(call),
      intercept: (conversationId, utterance) =>
        walkthrough.intercept(conversationId, utterance.text),
      drawn: (conversationId) => walkthrough.drawn(conversationId),
      ended: (conversationId, reason) => walkthrough.ended(conversationId, reason),
    },
    onCall: (call) => {
      computer.callChanged(call)
      setup.connectors.browserTalk.changed(call?.conversationId ?? null)
    },
    onEnded: (call, reason) => computer.callEnded(call, reason),
  })

  wireWalkthrough({ computer, voice, panels: () => panelsPort(claude, setup.panels), isReady })
  const { commitPush, harness } = await startServiceDesks({ ...setup, idePrefs })
  const scenarios = await startScenarios({
    ...setup,
    providers: [...runners.values()],
    service: () => setup.serviceAi.value.provider,
    taps,
  })
  const statistics = await startStatistics({
    dataDir: setup.dataDir,
    scenarios,
    workspace,
    chatIdOf: (provider, sessionId) =>
      runners.get(provider)?.chatIdOf(sessionId) ?? Promise.resolve(sessionId),
  })
  // Календарь и трекер поднимаются позже: ручку для телефона заполняет проводка ниже (ADR 0232).
  const planning: PlanningPort = { sources: null }
  // Уведомления - тоже позже, с заданиями: ручку для телефона заполняет проводка ниже (ADR 0245).
  const inbox: InboxPort = { sources: null, revision: 0 }
  // Задания, хранилище, git и Computer Use - тоже позже, ручку заполняет wireDesk (ADR 0259).
  const desk: DeskPort = { sources: null, tasks: 0, vault: 0 }
  const remote = await startRemote({
    ...setup,
    scenarios,
    tasks: taskRuns,
    voice: voice.service,
    planning,
    inbox,
    desk,
  })

  voice.changed = () => remote.voiceChanged()
  const secrets = await startSecrets({ ...setup, link: setup.connectors.secrets })
  const tracker = await startTracker({ ...setup, scenarios, idePrefs })
  // Облако синхронизирует обе книги одним заходом (ADR 0168, 0208).
  const cloud = await startCloud({
    ...setup,
    books: [tracker.book, secrets.book],
    watcher: tracker.watcher,
  })

  // Файлы комментариев трекера идут через тот же аккаунт облака частями (ADR 0236).
  tracker.connectFiles(() => cloud.cloud.files())
  // Задания и уведомления - после статистики: прогон заданий в ней - сессия IDE, а не человек.
  const automation = await startTasks({
    claude,
    panels: setup.panels,
    providers: runners,
    serviceAi: setup.serviceAi,
    connectors: setup.connectors,
    workspace,
    stats: statistics.stats,
    dataDir: setup.dataDir,
    getWindow: setup.getWindow,
    silent: setup.silent,
    inboxLink: setup.inboxLink,
    onTasks: () => remote.tasksChanged(),
    onInboxArrived: (item) => remote.inboxArrived(item),
    onInboxChanged: () => remote.inboxChanged(),
  })

  secrets.connectInbox(automation.inbox)
  wireSecretCapsule(secrets, computer, automation.inbox)
  const { definitions, memorySaver } = await createEditorServices(setup.dataDir, (state) =>
    broadcast('memorySaver:changed', state),
  )
  // Модели провайдера окно читает из его описания: новый каталог или своя модель - событием.
  const providers = new ProviderWatch((list) => broadcast('providers:changed', list), setup.panels)

  // Stop в капсуле и конец работы на компьютере - к чату панели, где она шла (ADR 0060, 0130).
  wireComputerChats(computer, {
    panels: setup.panels,
    workspace,
    getWindow: setup.getWindow,
    isReturnOn: () => idePrefs.value.returnAfterComputer,
    inCall: (key) => walkthrough.inCall(key),
  })
  const calendar = await startCalendar({
    ...setup,
    inbox: automation.inbox,
    secrets: secrets.book,
    clockFormat: () => idePrefs.value.clockFormat,
  })
  // Коннектор самой IDE оживает, когда поднялось всё, чем он управляет.
  const ports = workstationPorts({
    ...setup,
    scenarios,
    tasks: automation.tasks,
    tracker,
    calendar,
    harness,
  })

  setup.connectors.workstation.ports = ports
  // Кнопки уведомлений открывают карточку трекера и шлют её в очередь (ADR 0243).
  automation.inbox.cards = inboxCards(ports, (card) => {
    const window = setup.getWindow()

    if (window?.isMinimized()) window.restore()
    window?.show()
    window?.focus()
    broadcast('tracker:reveal', card)
  })
  // Прогоны, поднятые до этой строки (наверстывание при старте), телефон узнаёт сразу.
  taskRuns.runs = () => automation.tasks.view().runs
  remote.tasksChanged()
  // Телефон читает календарь и трекер (ADR 0232): каждая их перемена - новые версии в списке.
  planning.sources = planningSources(tracker, calendar, setup.connectors)
  tracker.onChanged(() => remote.planningChanged())
  calendar.onChanged(() => remote.planningChanged())
  remote.planningChanged()
  // Телефон читает уведомления и жмёт их кнопки (ADR 0245); перемены ленты уже идут в remote.
  inbox.sources = inboxSources(automation.inbox)
  remote.inboxChanged()
  wireDesk(desk, remote, {
    tasks: automation.tasks,
    secrets: secrets.service,
    git: gitSources(workspace, setup.gitStatus, commitPush),
    computer,
  })
  taps.onQueues = () => {
    remote.queuesChanged()
    tracker.runs.queuesChanged()
  }
  taps.onRun = (run) => remote.runChanged(run)
  statistics.observe('claude', claude.getState())
  eraseChatTraces({ ...setup, stats: statistics.stats, inbox: automation.inbox })

  return {
    scenarios,
    statistics,
    remote,
    tasks: automation.tasks,
    inbox: automation.inbox,
    taskWritings: automation.writings,
    definitions,
    memorySaver,
    idePrefs,
    commitPush,
    tracker,
    cloud,
    voice,
    calendar,
    secrets,
    harness,
    observeState: (provider, state) => {
      secrets.observe(provider, state)
      voice.service.state(provider, state)
      computer.conversationsChanged(state.conversations)
      providers.changed(provider, state)
      statistics.observe(provider, state)
      remote.panelChanged()
    },
    observeFeed: (patch) => {
      remote.feedPatched(patch)
      voice.service.feed(patch)

      // Последняя фраза разговора - капсуле Computer: пока модель думает между шагами, человек
      // видит, о чём (ADR 0057).
      const saying = latestSaying(patch)

      if (saying) computer.heard(patch.conversationId, saying)

      // Модель взялась за следующий шаг: экран ей ещё нужен или уже нет (ADR 0253).
      const step = latestStep(patch)

      if (step) computer.stepped(patch.conversationId, step)
    },
    observeCall: (call) => remote.called(call),
    projectsChanged: () => {
      statistics.projectsChanged()
      scenarios.projectsChanged(workspace.getState().projects.map((project) => project.rootPath))
      remote.workspaceChanged()
    },
    shutdown: async () => {
      // Порядок важен (связь, потом прогоны, потом база), но выход не ждёт дольше потолка:
      // постановка сценария в worktree тянется минутами, а ⌘Q и установка обновления - нет.
      // Сбой одного шага не должен оставить IDE незакрываемой.
      const steps = async () => {
        // Запуск компилятора запрещается сразу, а выхода его процесса ждём параллельно: зависший
        // процесс не должен отнимать потолок у заданий, сценариев и базы статистики.
        const editor = memorySaver.close().catch(warnShutdown)

        // Звонок кладётся первым: его реплики уходят в разговоры, которые гаснут ниже.
        voice.service.shutdown()
        setup.connectors.workstation.ports = null
        calendar.shutdown()
        await harness.dispose().catch(warnShutdown)
        await automation.shutdown().catch(warnShutdown)
        await remote.shutdown().catch(warnShutdown)
        // Запуск в срок - до облака, облако - до книг: его последний заход ещё пишет в них.
        await tracker.stopAutoRuns().catch(warnShutdown)
        await cloud.shutdown().catch(warnShutdown)
        await tracker.shutdown().catch(warnShutdown)
        await secrets.shutdown().catch(warnShutdown)
        await scenarios.shutdown().catch(warnShutdown)
        await statistics.stats.close().catch(warnShutdown)
        await editor
      }

      await Promise.race([steps(), delay(FEATURES_SHUTDOWN_MAX_MS)])
    },
  }
}
