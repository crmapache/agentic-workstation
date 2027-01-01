import type { BrowserWindow } from 'electron'

import type { ProviderId } from '@shared/providers'
import { SECOND_MS } from '@shared/time-units'
import { isWalkthroughReady } from '@shared/walkthrough'

import { eraseChatTraces } from './chat-traces'
import type { IdeFeatures } from './ide-features.types'
import { startServiceDesks } from './service-desks'
import { startSyncedBooks } from './synced-books'
import { artifactConfirm } from './artifacts/artifact-confirm'
import { artifactsPort } from './artifacts/artifact-port'
import { startCalendar } from './calendar/calendar-setup'
import type { ClaudeService } from './claude/claude-service'
import { wireComputerChats } from './computer/computer-chats'
import { tellComputer } from './computer/computer-feed'
import type { ConnectorsService } from './connectors/connectors-service'
import { createEditorServices } from './definitions/definition-setup'
import type { GitStatusService } from './git/git-status-service'
import { IdePrefsService } from './ide-prefs/ide-prefs-service'
import type { InboxLink } from './inbox/inbox-agent'
import { inboxCards } from './inbox/inbox-cards'
import { broadcast } from './ipc/broadcast'
import { startLiveView } from './live-view/live-setup'
import type { ProjectHarnessParts } from './project-harness/harness-desk'
import { ProviderWatch } from './providers/provider-registry'
import type { ScenarioProvider } from './providers/scenario-provider'
import { wireDesk, gitSources } from './remote/desk-sources'
import { panelsPort } from './remote/panel-ports'
import { startRemote, inboxSources, planningSources } from './remote/remote-setup'
import type { ScenarioTaps } from './scenarios/scenarios-setup'
import { startScenarios } from './scenarios/scenarios-setup'
import { wireSecretCapsule } from './secrets/secret-capsule'
import type { ServiceAiService } from './service-ai/service-ai-service'
import { startStatistics } from './statistics/statistics-wiring'
import { startTasks } from './tasks/tasks-setup'
import type { UpdateService } from './updates/update-service'
import { startVoice } from './voice/voice-setup'
import { wireWalkthrough } from './walkthrough/walkthrough-wiring'
import { raiseWindow } from './window/raise-window'
import type { WorkspaceService } from './workspace/workspace-service'
import { workstationPorts } from './workstation/workstation-ports'
import type { PanelRegistry } from './agents/panel/panel-registry'
import { replacedLoginCard } from './claude/accounts/replaced-login-card'
import type { SearchDesk } from './claude/search/search-desk'
import { wireInboxTidy } from './inbox/tidy/tidy-setup'
import type { InboxPort, TasksPort, PlanningPort } from './remote/bridge/bridge-ports'
import type { DeskPort } from './remote/bridge/desk-ports'

/** Сколько выход из IDE ждёт возможности IDE поверх провайдеров. */
const FEATURES_SHUTDOWN_MAX_MS = 10 * SECOND_MS

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const warnShutdown = (error: unknown) =>
  console.warn('[app] возможность IDE не остановилась:', error)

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
  /** «Только проектный харнес» (ADR 0319): виду Harness и проверкам заданий. */
  projectHarness: ProjectHarnessParts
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
      setup.connectors.browserBridge.talk.changed(call?.conversationId ?? null)
    },
    onEnded: (call, reason) => computer.callEnded(call, reason),
  })

  wireWalkthrough({ computer, voice, panels: () => panelsPort(claude, setup.panels), isReady })
  const { commitPush, harness, attachments } = await startServiceDesks({ ...setup, idePrefs })
  const live = await startLiveView({
    ...setup,
    isRecording: () => idePrefs.value.recordWork,
    // Remote Control поднимается позже: до него записям меняться не с чего.
    onRecordings: () => remote.panelChanged(),
  })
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
    live,
  })

  voice.changed = () => remote.voiceChanged()
  // Трекер, хранилище и артефакты - книги одного облачного аккаунта.
  const synced = await startSyncedBooks({ ...setup, scenarios, idePrefs })
  const { secrets, tracker, artifacts } = synced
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
    projectHarness: setup.projectHarness.policies,
    onTasks: () => remote.tasksChanged(),
    onInboxArrived: (item) => remote.inboxArrived(item),
    onInboxChanged: () => remote.inboxChanged(),
  })

  synced.connectInbox(automation.inbox)
  claude.panel.upkeep.onReplaced((replaced) => automation.inbox.post(replacedLoginCard(replaced)))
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
  // Уборка уведомлений (ADR 0290) знает, что уже решилось, от заданий, трекера и календаря.
  wireInboxTidy({
    ...setup,
    ...automation,
    tracker: tracker.tracker,
    calendar: calendar.service,
  })
  // Коннектор самой IDE оживает, когда поднялось всё, чем он управляет.
  const ports = workstationPorts({
    ...setup,
    scenarios,
    tasks: automation.tasks,
    tracker,
    calendar,
    harness,
    artifacts: artifactsPort(artifacts, artifactConfirm(setup.getWindow), setup.dataDir),
  })

  setup.connectors.workstation.ports = ports
  // Кнопки уведомлений открывают карточку трекера и шлют её в очередь (ADR 0243).
  automation.inbox.cards = inboxCards(
    ports,
    (card) => {
      raiseWindow(setup.getWindow())
      broadcast('tracker:reveal', card)
    },
    async (id) => {
      const isHere = await artifacts.open(id, true)

      if (isHere) raiseWindow(setup.getWindow())

      return isHere
    },
  )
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
  eraseChatTraces({
    ...setup,
    ...statistics,
    ...automation,
    files: attachments.service,
    recordings: live.recordings,
  })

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
    voice,
    calendar,
    harness,
    projectHarness: setup.projectHarness,
    synced,
    attachments,
    live,
    observeState: (provider, state) => {
      secrets.observe(provider, state)
      voice.service.state(provider, state)
      computer.conversationsChanged(state.conversations)
      live.conversationsChanged()
      providers.changed(provider, state)
      statistics.observe(provider, state)
      remote.panelChanged()
    },
    observeFeed: (patch) => {
      remote.feedPatched(patch)
      live.heard(patch)
      voice.service.feed(patch)

      tellComputer(computer, patch)
      setup.connectors.browserBridge.talk.heard(patch)
    },
    observeCall: (call) => remote.called(call),
    projectsChanged: () => {
      statistics.projectsChanged()
      scenarios.projectsChanged(workspace.getState().projects.map((project) => project.rootPath))
      remote.workspaceChanged()
      artifacts.projectsChanged()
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
        await live.shutdown().catch(warnShutdown)
        await harness.dispose().catch(warnShutdown)
        await automation.shutdown().catch(warnShutdown)
        await remote.shutdown().catch(warnShutdown)
        await synced.shutdown(warnShutdown)
        await scenarios.shutdown().catch(warnShutdown)
        await statistics.stats.close().catch(warnShutdown)
        await editor
      }

      await Promise.race([steps(), delay(FEATURES_SHUTDOWN_MAX_MS)])
    },
  }
}
