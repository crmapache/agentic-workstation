import { app } from 'electron'
import type { BrowserWindow } from 'electron'

import type { AgentPanelState } from '@shared/conversation'
import type { FeedPatch } from '@shared/conversation-feed'
import type { ConversationCall } from '@shared/panel-prefs'
import type { ProviderId } from '@shared/providers'
import { SECOND_MS } from '@shared/time-units'
import { isWalkthroughReady } from '@shared/walkthrough'

import { PROFILE_DIR_ENV } from './app-profile'
import { eraseChatTraces } from './chat-traces'
import { startServiceDesks } from './service-desks'
import type { CalendarRuntime } from './calendar/calendar-setup'
import { startCalendar } from './calendar/calendar-setup'
import type { ClaudeService } from './claude/claude-service'
import { wireComputerChats } from './computer/computer-chats'
import type { ConnectorsService } from './connectors/connectors-service'
import type { DefinitionService } from './definitions/definition-service'
import { createEditorServices } from './definitions/definition-setup'
import type { ExtensionsRuntime } from './extensions/extensions-setup'
import { startExtensions } from './extensions/extensions-setup'
import type { HarnessService } from './harness/harness-service'
import { IdePrefsService } from './ide-prefs/ide-prefs-service'
import type { InboxLink } from './inbox/inbox-agent'
import type { InboxService } from './inbox/inbox-service'
import { broadcast } from './ipc/broadcast'
import type { MemorySaverService } from './memory-saver/memory-saver-service'
import { ProviderWatch } from './providers/provider-registry'
import type { ScenarioProvider } from './providers/scenario-provider'
import { panelsPort } from './remote/panel-ports'
import type { RemoteService } from './remote/remote-service'
import { startRemote } from './remote/remote-setup'
import type { ScenarioService } from './scenarios/scenario-service'
import type { ScenarioTaps } from './scenarios/scenarios-setup'
import { startScenarios } from './scenarios/scenarios-setup'
import { wireSecretCapsule } from './secrets/secret-capsule'
import type { SecretsRuntime } from './secrets/secrets-setup'
import { startSecrets } from './secrets/secrets-setup'
import type { ServiceAiService } from './service-ai/service-ai-service'
import type { Statistics } from './statistics/statistics-wiring'
import { startStatistics } from './statistics/statistics-wiring'
import type { TaskAuthor } from './tasks/task-author'
import type { TaskService } from './tasks/task-service'
import { startTasks } from './tasks/tasks-setup'
import type { TrackerRuntime } from './tracker/tracker-setup'
import { startTracker } from './tracker/tracker-setup'
import type { UpdateService } from './updates/update-service'
import { desktopEndpoint, microphoneAllowed } from './voice/desktop-endpoint'
import type { VoiceRuntime } from './voice/voice-setup'
import { startVoice } from './voice/voice-setup'
import { dialWalkthrough } from './walkthrough/walkthrough-dial'
import { skillPlaces, installWalkthroughSkill } from './walkthrough/walkthrough-skill'
import type { WorkspaceService } from './workspace/workspace-service'
import { workstationPorts } from './workstation/workstation-ports'
import type { PanelRegistry } from './agents/panel/panel-registry'
import { latestSaying } from './claude/feed/latest-saying'
import type { SearchDesk } from './claude/search/search-desk'
import type { CommitPushDesk } from './git/commit-push/commit-push'
import type { TasksPort } from './remote/bridge/bridge-ports'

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
  /** ИИ пишет задание из слов человека. */
  taskAuthor: TaskAuthor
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
  /** Расширения IDE (ADR 0091): песочницы, работа с ИИ над ними, магазин. */
  extensions: ExtensionsRuntime
  /** Трекер задач (ADR 0101) с облаком (ADR 0102) и карточками в очередях сценариев. */
  tracker: TrackerRuntime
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
  /** Папка расширений IDE (ADR 0091): своя у копии с отдельным профилем. */
  extensionsRoot: string
  /** Самообновление: коннектор IDE проверяет выпуск по просьбе /build (ADR 0182). */
  updates: UpdateService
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
  const voice = await startVoice({
    dataDir: setup.dataDir,
    workspace,
    panels: () => panelsPort(claude, setup.panels).list(),
    walkthrough: {
      isReady: (path) => isWalkthroughReady(setup.connectors.getState().connectors, path),
      started: (conversationId) => walkthrough.started(conversationId),
      viewed: (call) => walkthrough.viewed(call),
      intercept: (conversationId, utterance) =>
        walkthrough.intercept(conversationId, utterance.text),
      drawn: (conversationId) => walkthrough.drawn(conversationId),
      ended: (conversationId, reason) => walkthrough.ended(conversationId, reason),
    },
    onCall: (call) => computer.callChanged(call),
    onEnded: (call, reason) => computer.callEnded(call, reason),
  })

  // Пауза и микрофон звонка - кнопки капсулы Computer Use (ADR 0150).
  computer.callButtons = {
    pause: (callId, on) => voice.service.pause(callId, on),
    mute: (callId, on) => voice.service.call(callId)?.mute(on),
  }

  // Показ Walkthrough внутри звонка (ADR 0134, 0135, 0140): подсветка, вопросы и действия Computer
  // Use - в такт голосу звонка, кнопки пульта - ему же.
  walkthrough.call = (conversationId) => {
    const call = voice.service.callIn(conversationId)

    return (
      call && {
        id: call.view.id,
        speechSoFar: () => call.show.speechSoFar(),
        say: (text) => call.show.say(text),
        cue: (cue) => call.show.cue(cue),
        listen: (on) => call.show.listen(on),
        hearing: () => call.show.hearing(),
        deaf: () => {
          const { state, muted } = call.view

          return state === 'paused' || muted
        },
        paused: () => call.view.state === 'paused',
        live: () => call.live(),
        showing: (on) => call.show.showing(on),
        hangUp: () => call.end('hangup'),
      }
    )
  }
  // Скилл walkthrough (ADR 0142) - в папки скиллов человека, только из собранной IDE: dev, копия
  // окна и проверки со своим профилем их не трогают - иначе dev и установленная переписывали бы
  // текст друг друга.
  if (app.isPackaged && !process.env[PROFILE_DIR_ENV]) {
    void skillPlaces()
      .then(installWalkthroughSkill)
      .catch((error: unknown) => console.warn('[walkthrough] the skill was not written:', error))
  }
  // Звонок с экраном по скиллу walkthrough (ADR 0142): то же, что микрофон в поле ввода этого чата.
  computer.dial.start = (conversationId) =>
    dialWalkthrough(conversationId, {
      ownerOf: (id) => {
        for (const port of panelsPort(claude, setup.panels).list()) {
          const conversation = port.getState().conversations.find((one) => one.id === id)

          if (conversation)
            return { provider: port.provider, projectPath: conversation.projectPath }
        }

        return null
      },
      isReady: (path) => isWalkthroughReady(setup.connectors.getState().connectors, path),
      voice: () => voice.service.view(),
      microphone: microphoneAllowed,
      start: (request) => voice.service.start(desktopEndpoint, request),
    })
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
  const remote = await startRemote({ ...setup, scenarios, tasks: taskRuns, voice: voice.service })

  voice.changed = () => remote.voiceChanged()
  // Хранилище - до трекера: облако синхронизирует обе книги одним заходом (ADR 0168).
  const secrets = await startSecrets({ ...setup, link: setup.connectors.secrets })
  const tracker = await startTracker({ ...setup, scenarios, secrets: secrets.book })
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
  // Календарь - после Stop капсулы: его чтение по экрану гаснет тем же Stop.
  const calendar = await startCalendar({ ...setup, inbox: automation.inbox, secrets: secrets.book })
  // Коннектор самой IDE оживает, когда поднялось всё, чем он управляет; расширения - вслед за
  // портами: их ручка ide.control зовёт те же инструменты.
  let extensions: ExtensionsRuntime | null = null

  setup.connectors.workstation.ports = workstationPorts({
    ...setup,
    scenarios,
    tasks: automation.tasks,
    tracker,
    calendar,
    harness,
    extensions: () => extensions?.service ?? null,
  })
  extensions = await startExtensions({
    root: setup.extensionsRoot,
    userData: setup.dataDir,
    workspace,
    inbox: automation.inbox,
    workstation: setup.connectors.workstation,
    panels: setup.panels,
    connectors: setup.connectors,
  })
  // Прогоны, поднятые до этой строки (наверстывание при старте), телефон узнаёт сразу.
  taskRuns.runs = () => automation.tasks.view().runs
  remote.tasksChanged()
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
    taskAuthor: automation.author,
    definitions,
    memorySaver,
    extensions,
    idePrefs,
    commitPush,
    tracker,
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
        // Расширения - первыми: их хуки и вызовы ходят в то, что гаснет ниже.
        await extensions?.shutdown().catch(warnShutdown)
        setup.connectors.workstation.ports = null
        calendar.shutdown()
        await harness.dispose().catch(warnShutdown)
        await automation.shutdown().catch(warnShutdown)
        await remote.shutdown().catch(warnShutdown)
        await tracker.shutdown().catch(warnShutdown)
        // После облака: его последний заход ещё пишет в книгу хранилища.
        await secrets.shutdown().catch(warnShutdown)
        await scenarios.shutdown().catch(warnShutdown)
        await statistics.stats.close().catch(warnShutdown)
        await editor
      }

      await Promise.race([steps(), delay(FEATURES_SHUTDOWN_MAX_MS)])
    },
  }
}
