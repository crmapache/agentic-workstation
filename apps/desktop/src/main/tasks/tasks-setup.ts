import { join } from 'node:path'

import type { BrowserWindow } from 'electron'
import { Notification, powerMonitor } from 'electron'

import type { InboxItem } from '@shared/inbox'
import type { ProviderId } from '@shared/providers'
import { SECOND_MS } from '@shared/time-units'

import type { ClaudeService } from '../claude/claude-service'
import type { ConnectorsService } from '../connectors/connectors-service'
import { openOutside } from '../fs/outside-open'
import { GoalBook } from '../goals/goal-book'
import type { StoredGoals } from '../goals/goal-book'
import { GOAL_SERVER } from '../goals/goal-briefing'
import { goalServer } from '../goals/goal-tools'
import { InboxAgent } from '../inbox/inbox-agent'
import type { InboxLink } from '../inbox/inbox-agent'
import { bannerOf } from '../inbox/inbox-banner'
import { isProjectSeen } from '../inbox/inbox-scope'
import { InboxService } from '../inbox/inbox-service'
import type { StoredInbox } from '../inbox/inbox-service'
import { broadcast } from '../ipc/broadcast'
import { loginShellEnv } from '../process/shell-env'
import type { HarnessPolicies } from '../project-harness/project-harness'
import { harnessEnv } from '../project-harness/project-harness'
import type { ScenarioProvider } from '../providers/scenario-provider'
import { serviceTaskAuthor } from '../providers/service-task-author'
import { workModels, serviceGoalChecks } from '../providers/service-work'
import type { ServiceAiService } from '../service-ai/service-ai-service'
import type { StatsService } from '../statistics/stats-service'
import { JsonFile } from '../storage/json-file'
import { onTimeZoneChange } from '../time-zone/zone-watch'
import { openExternalWeb } from '../window/open-external'
import { projectName } from '../workspace/project-name'
import type { WorkspaceService } from '../workspace/workspace-service'
import type { PanelRegistry } from '../agents/panel/panel-registry'
import { RatingBook } from '../inbox/ratings/rating-book'
import type { StoredRatings } from '../inbox/ratings/rating-book'
import { CheckBridge } from './check-bridge'
import { TaskBook } from './task-book'
import type { StoredTasks } from './task-book'
import { taskChats } from './task-chats'
import { TaskService } from './task-service'
import { taskWritings } from './task-writings'
import type { TaskWritings } from './task-writings'

/** Такт часов заданий и напоминаний: срок «в 9:00» сработает не позже 9:00:20. */
const TICK_MS = 20 * SECOND_MS

/** Первый такт - вскоре после старта: пропущенное, пока IDE была закрыта, наверстывается. */
const FIRST_TICK_MS = 5 * SECOND_MS

export type TasksSetup = {
  claude: ClaudeService
  /** Панели провайдеров: прогоны открываются их вкладками, уведомления отвечают их разговорам. */
  panels: PanelRegistry
  /** Исполнители провайдеров - те же, что у сценариев: прогон идёт на провайдере задания. */
  providers: ReadonlyMap<ProviderId, ScenarioProvider>
  /** Провайдер служебной работы (Settings → AI): проверки поручений и черновики заданий. */
  serviceAi: ServiceAiService
  /** Коннекторы: сторожа поручений, свой сервер поручения и правило отправки (ADR 0080). */
  connectors: ConnectorsService
  workspace: WorkspaceService
  stats: StatsService
  dataDir: string
  /** «Только проектный харнес» (ADR 0319): проверка узнаёт подтверждённый HARNESS.md. */
  projectHarness: HarnessPolicies
  getWindow: () => BrowserWindow | null
  /** Все звуки IDE выключены (кнопка в строке состояния): баннер ОС - без своего звука. */
  silent: () => boolean
  /** Связь коннектора уведомлений: сюда встаёт агент уведомлений (ADR 0069). */
  inboxLink: InboxLink
  /** Задания или прогоны поменялись - кроме окна, это видит телефон Remote Control. */
  onTasks: () => void
  /** Уведомление стало видно (не тихое) - телефону: важное пушем (ADR 0243). */
  onInboxArrived: (item: InboxItem) => void
  /** Лента уведомлений поменялась - телефону новая версия в списке машины (ADR 0243). */
  onInboxChanged: () => void
}

export type Tasks = {
  tasks: TaskService
  inbox: InboxService
  /** ИИ пишет задание из слов человека в фоне и сохраняет его сам (ADR 0213). */
  writings: TaskWritings
  shutdown: () => Promise<void>
}

/**
 * Окно на виду - баннер ОС не нужен: карточка уже в углу окна. Все звуки IDE выключены -
 * баннер приходит молча.
 */
const showBanner = (
  item: InboxItem,
  getWindow: () => BrowserWindow | null,
  silent: boolean,
  workspace: WorkspaceService,
) => {
  const window = getWindow()

  if (!Notification.isSupported() || window?.isFocused()) return

  const { title, subtitle, body } = bannerOf(item, projectName(item.projectPath, workspace))
  const note = new Notification({ title, subtitle, body, silent })

  note.on('click', () => {
    const shown = getWindow()

    if (shown?.isMinimized()) shown.restore()
    shown?.show()
    shown?.focus()
    broadcast('inbox:reveal', { itemId: item.id })
  })
  note.show()
}

/**
 * Задания по расписанию и уведомления IDE (ADR 0069) - вместе: прогоны спрашивают человека
 * уведомлениями, кнопки уведомлений отвечают прогонам и разговорам панели. Часы тикают сами и
 * ещё раз, когда машина проснулась: срок, проспанный в сне, наверстывается сразу.
 */
export const startTasks = async (setup: TasksSetup): Promise<Tasks> => {
  const { claude, workspace, getWindow, connectors } = setup
  const { book, interrupted } = await TaskBook.load(
    new JsonFile<StoredTasks>(join(setup.dataDir, 'tasks.json')),
  )
  const goalBook = await GoalBook.load(
    new JsonFile<StoredGoals>(join(setup.dataDir, 'goals.json'), { mode: 0o600 }),
  )

  // Жизни, чьих прогонов книга заданий уже не помнит, - не нужны.
  goalBook.keepOnly(new Set(book.runs.map((run) => run.id)))
  const knownFolders = () => {
    const state = workspace.getState()

    return [...state.projects, ...state.recentProjects].map((project) => project.rootPath)
  }
  const work = {
    setting: () => setup.serviceAi.value,
    runner: (id: ProviderId) => setup.providers.get(id) ?? null,
    models: workModels(claude),
    dataDir: setup.dataDir,
  }
  const bridge = new CheckBridge(() => connectors.browserBridge.checks.checks)
  const chats = taskChats({
    panels: setup.panels,
    provider: (id) => setup.providers.get(id) ?? null,
    workspace,
    runBySession: (sessionId) => tasks.runBySession(sessionId),
  })
  const tasks: TaskService = new TaskService(book, {
    dataDir: setup.dataDir,
    host: { provider: (id) => setup.providers.get(id) ?? null },
    folderKnown: (path) => knownFolders().includes(path),
    openChat: chats.openChat,
    sendToChat: chats.sendToRunChat,
    onState: (state) => {
      broadcast('tasks:changed', state)
      setup.onTasks()
    },
    onRunFinished: (run) => {
      // Статистика знает разговор по id провайдера (поток Codex, сессия OpenCode).
      void setup.providers
        .get(run.provider)
        ?.chatIdOf(run.sessionId)
        .then((chatId) => {
          if (chatId) setup.stats.noteIdeSession(run.provider, chatId, 'task')
        })
    },
    goals: {
      book: goalBook,
      probe: (projectPath, server, tool, args, signal) =>
        connectors.goals.probe({ projectPath, server, tool, args, signal }),
      checker: serviceGoalChecks(work, (projectPath) => connectors.goals.readTools(projectPath)),
    },
    // Проверка перед запуском (ADR 0241): оболочка человека и его Chrome через коннектор Browser.
    checks: {
      shellEnv: loginShellEnv,
      browser: () => bridge,
      harnessEnv: (projectPath) => harnessEnv(setup.projectHarness, projectPath),
    },
  })
  const goals = tasks.goals.desk

  // Свой сервер поручения - только процессам живых поручений; правило отправки людям - шлюзу.
  connectors.goals.serveIde(
    GOAL_SERVER,
    goalServer(goals, (sessionId) => goals.outboundOf(sessionId) !== null),
  )
  connectors.goals.gate = {
    outboundOf: (sessionId) => goals.outboundOf(sessionId),
    confirm: (sessionId, call, signal) => tasks.goals.confirm(sessionId, call, signal),
  }
  const inbox = await InboxService.load(
    new JsonFile<StoredInbox>(join(setup.dataDir, 'inbox.json')),
    {
      onState: (state) => {
        broadcast('inbox:changed', state)
        setup.onInboxChanged()
      },
      onArrived: (item) => {
        // Тихое (ADR 0243) - только в ленте: ни карточки в углу, ни звука, ни баннера.
        if (item.quiet) return

        broadcast('inbox:arrived', item)
        showBanner(item, getWindow, setup.silent(), workspace)
        setup.onInboxArrived(item)
      },
    },
  )
  inbox.ratings = await RatingBook.load(
    new JsonFile<StoredRatings>(join(setup.dataDir, 'inbox-ratings.json')),
  )
  inbox.routes = {
    tasks,
    sendToChat: chats.sendToOrigin,
    openPath: (path) => openOutside(path, false),
    openUrl: openExternalWeb,
  }
  tasks.inbox = inbox
  setup.inboxLink.agent = new InboxAgent(
    inbox,
    chats.originOf,
    (origin) => {
      if (origin.kind === 'task') tasks.noteNotified(origin.runId)
    },
    { task: (taskId) => tasks.task(taskId), cards: () => inbox.cards },
    {
      nameOf: (path) => projectName(path, workspace),
      isSeen: (path) => isProjectSeen(connectors.getState().connectors, path),
    },
  )

  // Прогоны, которые оборвала закрытая IDE, - уведомлением: продолжить ли. Поручения
  // продолжаются сами (ADR 0080).
  for (const run of interrupted) inbox.finished(run, tasks.task(run.taskId))
  tasks.restoreGoals()

  const writings = taskWritings({
    author: serviceTaskAuthor(work, connectors),
    save: (draft) => tasks.save(draft),
    folderKnown: (path) => knownFolders().includes(path),
    onChange: (list) => broadcast('tasks:writingsChanged', list),
    now: () => Date.now(),
  })

  const tick = () => {
    inbox.tick()
    void tasks.tick().catch((error: unknown) => console.warn('[tasks] такт часов упал:', error))
  }
  const clock = setInterval(tick, TICK_MS)
  const first = setTimeout(tick, FIRST_TICK_MS)

  clock.unref()
  first.unref()
  powerMonitor.on('resume', tick)

  const unwatchZone = onTimeZoneChange(tick)

  return {
    tasks,
    inbox,
    writings,
    shutdown: () => {
      writings.stopAll()
      inbox.tidy?.stop()
      bridge.close()
      clearInterval(clock)
      clearTimeout(first)
      powerMonitor.off('resume', tick)
      unwatchZone()
      connectors.goals.gate = null
      setup.inboxLink.agent = null

      return tasks.shutdown()
    },
  }
}
