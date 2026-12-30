import type { AccountsState } from '@shared/accounts'
import type {
  CalendarState,
  CalendarOutcome,
  CalendarSignIns,
  CalendarSourceDraft,
  CalendarSourcePatch,
  GoogleCalendarsOutcome,
} from '@shared/calendar'
import type { CalendarMeeting, CalendarOverlap } from '@shared/calendar-overlaps'
import type { SearchAnswer, AiSearchOutcome } from '@shared/claude-search'
import type { ClockFormat } from '@shared/clock'
import type { Connector } from '@shared/connectors'
import type {
  HistoryEntry,
  PermissionMode,
  AgentPanelState,
  ImageAttachment,
  RequestResponse,
  ConversationOptions,
} from '@shared/conversation'
import type { FleetTranscript, VoiceNoticeCode, ConversationFeed } from '@shared/conversation-feed'
import type {
  InboxItem,
  InboxRating,
  InboxOutcome,
  InboxActRequest,
  InboxReminderRequest,
} from '@shared/inbox'
import type { InboxTidy } from '@shared/inbox-tidy'
import type { CommandHint } from '@shared/message-draft'
import type { AsideExchange } from '@shared/panel-extras'
import type { ProviderId, ProviderInfo } from '@shared/providers'
import type { RewindScope, RewindOutcome, RewindPreview } from '@shared/rewind'
import type {
  QueueAction,
  ScenarioQueuesView,
  ScenarioStartOutcome,
  ScenarioStartRequest,
} from '@shared/scenario-queues'
import type { RunState, ScenarioRun, RunQuestionRef } from '@shared/scenario-runs'
import type {
  StepLogPage,
  RunControlRefusal,
  ScenarioRunControl,
  ScenarioHourRequest,
  ScenarioSaveOutcome,
  ScenarioShelvesView,
  ScenarioDraftOutcome,
} from '@shared/scenario-view'
import type { Scenario, ScenarioCode, ScenarioScope } from '@shared/scenarios'
import type { TaskRunSummary } from '@shared/tasks'
import type {
  TrackerOp,
  TrackerBoard,
  TrackerOutcome,
  TrackerSendOutcome,
  TrackerSendRequest,
} from '@shared/tracker'
import type { TrackerComment } from '@shared/tracker-comments'
import type { VoiceOutgoing } from '@shared/voice'
import type { WorkspaceState } from '@shared/workspace'

import type { LiveDesk } from '../../live-view/live-desk'
import type { RecordingStore } from '../../recordings/recording-store'
import type { TrackerPlace } from '../../tracker/tracker-spaces'
import type { VoiceService } from '../../voice/voice-service'
import type { DeskPort } from './desk-ports'

/**
 * Что мост Remote Control берёт у IDE - узко, только публичные действия сервисов, которыми
 * пользуется и окно. Мост не знает ни процессов CLI, ни движка сценариев; тест подставляет
 * подделки этих портов.
 */

/**
 * Разговоры одной панели провайдера (ADR 0083): Claude Code, Codex, открытые модели. id
 * разговоров - UUID вкладок, у двух панелей они не совпадают: команду по id ведёт панель, у
 * которой этот разговор. Своё Claude Code (слои настроек, продолжение после лимита, вопрос
 * сбоку) - необязательными методами: у других провайдеров их нет, и мост отказывает.
 */
export type ConversationsPort = {
  provider: ProviderId
  /**
   * Провайдер для всего, что не панель (как providers:list): на месте ли, модели, режимы и
   * уровни - по нынешнему состоянию панели; null - CLI ещё ищут.
   */
  info: () => ProviderInfo | null
  getState: () => AgentPanelState
  /**
   * Освежить лимиты выбранного аккаунта панели (agent:refreshUsage): телефон смотрит разговор, а
   * окно, может, показывает другую панель. Чаще своего шага панель аккаунт всё равно не спросит.
   */
  refreshUsage: () => Promise<unknown>
  getFeed: (conversationId: string) => Promise<ConversationFeed>
  /** voice - реплика голосового звонка (ADR 0104): скрытая пометка модели и микрофон в ленте. */
  /**
   * Отметка голосового звонка в ленте разговора (ADR 0104): начался, кончился, что человек
   * услышал из перебитого ответа.
   */
  voiceNotice: (conversationId: string, code: VoiceNoticeCode, detail: string) => void
  send: (
    conversationId: string,
    message: { text: string; images: ImageAttachment[]; voice?: VoiceOutgoing | undefined },
  ) => Promise<unknown>
  respond: (conversationId: string, requestId: string, response: RequestResponse) => unknown
  interrupt: (conversationId: string) => unknown
  /**
   * Новый разговор в проекте с выбором сразу - до того, как поднимется процесс. Ответ - id
   * созданного: не догадка по разнице списков, которую сбил бы разговор, открытый в окне в
   * ту же секунду.
   */
  newConversation: (projectPath: string, options: ConversationOptions) => Promise<string>
  /**
   * Закрыть вкладку, как крестик окна (agent:closeConversation): разговор остаётся в истории.
   * Им же откатывается неудачное создание.
   */
  close: (conversationId: string) => Promise<unknown>
  /**
   * Удалить разговор насовсем по просьбе человека (ADR 0155). true - провайдер стёр сессию
   * целиком; false - что-то осталось на диске, разговор виден в истории.
   */
  delete: (conversationId: string) => Promise<boolean>
  /**
   * Удалить прошлый разговор прямо из истории проекта (ADR 0155). true/false - как у delete; null
   * - такого разговора в истории проекта нет.
   */
  deleteHistory: (projectPath: string, sessionId: string) => Promise<boolean | null>
  setOptions: (conversationId: string, options: ConversationOptions) => unknown
  /**
   * Форк в новой вкладке (agent:fork): весь разговор или до сообщения человека; ответ - id новой
   * вкладки (ADR 0259).
   */
  fork: (conversationId: string, beforeMessageId: string | null) => Promise<string>
  /** Закрепить вкладку с её группой форков (agent:setPinned). */
  pin: (conversationId: string, pinned: boolean) => unknown
  /**
   * Запретил ли режим без вопросов хоть один слой настроек проекта (claudeConfig:project) - то,
   * по чему окно гасит bypass в меню MODE. Нет - слоёв настроек у провайдера нет.
   */
  bypassDisabled?: ((projectPath: string) => Promise<boolean>) | undefined
  /**
   * Режим новых вкладок человека в проекте (AgentPanel.newTabMode): его получает задание, которое
   * завёл агент (ADR 0121). Нет - режим неизвестен, задание агента спрашивает каждый шаг.
   */
  newTabMode?: ((projectPath: string) => Promise<PermissionMode>) | undefined
  rename: (conversationId: string, title: string) => Promise<unknown>
  /**
   * Команды и скиллы проекта и пользователя на диске (claude:listCommands) - для каталога «/».
   * Нет - провайдер команд с диска не читает (capabilities.diskCommands).
   */
  diskCommands?: ((projectPath: string) => Promise<CommandHint[]>) | undefined
  /** Прошлые разговоры проекта (agent:listHistory). */
  history: (projectPath: string) => Promise<HistoryEntry[]>
  /**
   * Открыть прошлый разговор вкладкой (agent:openHistory). Ответ - id вкладки; null - такого
   * разговора у проекта нет (транскрипт пропал), а не исключение посреди команды.
   */
  openHistory: (projectPath: string, sessionId: string) => Promise<string | null>
  /** Страница ранней истории в ленту IDE (agent:loadEarlier); ответ - лента целиком. */
  loadEarlier: (conversationId: string) => Promise<ConversationFeed>
  /** Картинка сообщения целиком, data URL (agent:getImage); null - её нет. */
  image: (conversationId: string, messageId: string, index: number) => Promise<string | null>
  /** Отложить до конца хода (agent:enqueue); разговор свободен - уходит сразу. */
  enqueue: (
    conversationId: string,
    message: { text: string; images: ImageAttachment[] },
  ) => Promise<unknown>
  unqueue: (conversationId: string, queuedId: string) => unknown
  moveQueued: (conversationId: string, queuedId: string, toIndex: number) => unknown
  sendQueued: (conversationId: string, queuedId: string) => Promise<unknown>
  forceStop: (conversationId: string) => unknown
  /** Остановить задачу CLI (stop_task): субагента или фоновую команду, ход не трогается. */
  stopTask: (conversationId: string, taskId: string) => unknown
  rewindPreview: (conversationId: string, messageId: string) => Promise<RewindPreview>
  rewind: (conversationId: string, messageId: string, scope: RewindScope) => Promise<RewindOutcome>
  /** «Don't continue» под планом продолжения (claudePanel:cancelCarryOn). */
  cancelCarryOn?: ((conversationId: string) => unknown) | undefined
  /**
   * Вопрос сбоку от телефона (AsideDesk.askFor): итог, когда он пришёл; null - id уже занят или
   * разговор сменился раньше ответа.
   */
  askAside?:
    | ((conversationId: string, question: string, askId: string) => Promise<AsideExchange | null>)
    | undefined
  cancelAside?: ((conversationId: string, askId: string) => unknown) | undefined
  /**
   * Разговор агента флота workflow с диска (claude:readFleetAgent): у панели без флота (не
   * Claude Code) его нет - отказ notSupported.
   */
  readFleetAgent?:
    ((conversationId: string, fleetAgentId: string) => Promise<FleetTranscript>) | undefined
}

/** Панели провайдеров IDE - всё, что телефону о разговорах, с чьими бы они ни были. */
export type PanelsPort = {
  /** Панели по порядку: первой - Claude Code. */
  list: () => readonly ConversationsPort[]
  /**
   * Поискать CLI провайдеров заново (providers:list): их могли поставить, пока IDE открыта.
   * Перемена придёт состоянием панели.
   */
  refresh: () => Promise<unknown>
  /**
   * Файл с телефона - в каталог вставок IDE (claude:savePasted): путь на диске или null (пустой,
   * тяжелее потолка, не записался). Тот же путь, что у документа, вставленного в поле IDE любой
   * панели.
   */
  saveFile: (name: string, data: string) => Promise<string | null>
}

/** Поиск по разговорам проекта (SearchDesk): индексом и моделью. */
export type SearchPort = {
  find: (projectPath: string, query: string) => Promise<SearchAnswer>
  ask: (projectPath: string, runId: string, query: string) => Promise<AiSearchOutcome>
  cancel: (runId: string) => void
}

/**
 * Аккаунты Claude Code (AccountService и переезд панели): список и те же действия, что у
 * каналов accounts:* окна.
 */
export type AccountsPort = {
  /** Аккаунты и их лимиты, как в состоянии панели (AgentPanelState.accounts). */
  state: () => AccountsState
  /** Видны ли лимиты одной модели (PanelPrefs.modelLimits панели Claude, ADR 0178). */
  modelLimits: () => boolean
  /** Освежить лимиты аккаунтов - каждый не чаще своего шага; ответ - когда цифры пришли. */
  refreshUsage: (accountIds: string[]) => Promise<unknown>
  /**
   * Обновить аккаунты, как accounts:refresh окна: проверка входа, обслуживание и каталоги
   * моделей - в фоне (ClaudeService.refreshAccounts); ответ - когда вход проверен.
   */
  refreshStatus: () => Promise<unknown>
  /**
   * Выбрать аккаунт для всех разговоров: процессы переезжают, как освободятся. Сбывается, когда
   * аккаунт стал текущим (до этого служба узнаёт его каталог моделей).
   */
  use: (accountId: string) => Promise<unknown>
  rename: (accountId: string, alias: string) => void
  forget: (accountId: string) => Promise<unknown>
  /** Выйти из обычного входа и перейти на соседний вошедший (PanelDesk.logout). */
  logout: () => Promise<unknown>
}

/** Коннекторы IDE (ConnectorsService): прочитать и переподключить. */
export type ConnectorsPort = {
  list: () => Connector[]
  reconnect: (connectorId: string) => Promise<unknown>
}

/**
 * Картинки для телефона: уменьшить, чтобы ответ влез в кадр. Это Electron (nativeImage), а мост
 * его не знает - тест подставляет свою подделку.
 */
export type PicturesPort = {
  /** JPEG не больше edge по длинной стороне, data URL; картинку не прочесть - null. */
  shrink: (dataUrl: string, edge: number, quality: number) => string | null
}

/** Сценарии на уровне IDE (ScenarioService, ADR 0039). */
export type ScenariosPort = {
  queuesView: () => ScenarioQueuesView
  start: (request: ScenarioStartRequest) => Promise<ScenarioStartOutcome>
  act: (queueId: string, action: QueueAction) => Promise<ScenarioCode | null>
  run: (projectPath: string, runId: string) => Promise<ScenarioRun | null>
  /** seen - для какого состояния нарисована кнопка на телефоне. */
  control: (
    projectPath: string,
    runId: string,
    action: ScenarioRunControl,
    seen: RunState,
  ) => RunControlRefusal | null
  /** false - вопроса, который видел телефон (asked), уже нет. */
  answer: (
    projectPath: string,
    runId: string,
    allow: boolean,
    text: string,
    asked: RunQuestionRef,
  ) => boolean
  tell: (projectPath: string, runId: string, text: string, images: ImageAttachment[]) => boolean
  carryOn: (runId: string) => Promise<ScenarioCode | null>
  shelves: (projectPath: string) => Promise<ScenarioShelvesView>
  fetch: (projectPath: string, id: string, scope: ScenarioScope) => Promise<Scenario | null>
  duplicate: (projectPath: string, id: string, scope: ScenarioScope) => Promise<ScenarioCode | null>
  delete: (projectPath: string, id: string, scope: ScenarioScope) => Promise<ScenarioCode | null>
  draft: (
    projectPath: string,
    draftId: string,
    description: string,
    scope: ScenarioScope,
  ) => Promise<ScenarioDraftOutcome>
  cancelDraft: (draftId: string) => void
  save: (
    projectPath: string,
    scenario: Scenario,
    scope: ScenarioScope,
  ) => Promise<ScenarioSaveOutcome>
  /** Журнал шага (key - шаг, 'head' - голова); earlier - подгрузить страницу выше. */
  log: (projectPath: string, runId: string, key: string, earlier: boolean) => Promise<StepLogPage>
  starRun: (projectPath: string, runId: string, starred: boolean) => Promise<ScenarioCode | null>
  deleteRun: (projectPath: string, runId: string) => Promise<ScenarioCode | null>
  schedule: (projectPath: string, hour: ScenarioHourRequest) => Promise<ScenarioCode | null>
  unschedule: (projectPath: string, scheduleId: string) => Promise<ScenarioCode | null>
}

/** Задания по расписанию (TaskService, ADR 0069): их прогоны - работа проекта на телефоне. */
export type TasksPort = {
  /** Прогоны всех заданий, как у tasks:get окна. */
  runs: () => readonly Pick<TaskRunSummary, 'projectPath' | 'state'>[]
}

export type WorkspacePort = {
  getState: () => WorkspaceState
  /** Открыть недавний проект вкладкой в окне IDE (workspace:openRecentProject). */
  openRecent: (rootPath: string) => Promise<unknown>
}

/**
 * Голосовой звонок с телефона (ADR 0104): можно ли звонить и сам звонок - тем же сервисом, что
 * у кнопки в панели; чтение ответа вслух (ADR 0106) - тоже. Нет порта - IDE без голоса (тест моста).
 */
export type VoicePort = Pick<
  VoiceService,
  'capability' | 'startHome' | 'call' | 'end' | 'read' | 'stopReading'
>

/**
 * Календарь и трекер IDE для чтения с телефона (ADR 0232): те же сервисы, что у видов Calendar и
 * Tracker окна. revision - номер перемены, растёт с каждой: по нему телефон перечитывает экран.
 */
export type PlanningSources = {
  calendar: {
    state: () => CalendarState
    /** Встречи и накладки периода по видимым источникам - как сетка окна. */
    meetingsIn: (
      from: number,
      to: number,
    ) => { meetings: CalendarMeeting[]; overlaps: CalendarOverlap[] }
    clockFormat: () => ClockFormat
    /** Вид открыли: давно прочитанные прямые источники освежаются (calendar:viewed). */
    viewed: () => void
    /** Sync всех источников, с ИИ - как кнопка в шапке вида (calendar:sync). */
    sync: () => void
    revision: () => number
    /** Накладку видел человек или снял отметку (calendar:markOverlap, ADR 0259). */
    markOverlap: (key: string, seen: boolean) => Promise<unknown>
    /**
     * Источник из формы (calendar:saveSource): новый или поменявший календарь сразу читается, и
     * ИИ тоже - человек только что настроил его и ждёт.
     */
    save: (draft: CalendarSourceDraft) => Promise<CalendarOutcome>
    patch: (id: string, patch: CalendarSourcePatch) => Promise<unknown>
    /** Удалить источник: его синк отменяется раньше (calendar:removeSource). */
    remove: (id: string) => Promise<unknown>
    /** Прочитать один источник, и ИИ-источник тоже (calendar:sync с id). */
    syncOne: (id: string) => void
    /** Календари аккаунта Google коннектора - для формы (calendar:googleCalendars). */
    googleCalendars: (connectorId: string) => Promise<GoogleCalendarsOutcome>
    /** Общие записи входа хранилища, без значений (calendar:signIns, ADR 0177). */
    signIns: () => CalendarSignIns
    /**
     * Профили Chrome, где ИИ может читать календарь: подключённые и те, где стоит расширение, -
     * тот же выбор, что у формы окна.
     */
    browserProfiles: () => string[]
  }
  tracker: {
    /** Доска проекта, если она есть; ничего не заводит (TrackerService.boardIfAny). */
    boardIfAny: (place: TrackerPlace) => Promise<TrackerBoard | null>
    /** Лог карточки (ADR 0236) по времени; null - на доске проекта её нет. Ничего не заводит. */
    comments: (place: TrackerPlace, cardId: string) => Promise<TrackerComment[] | null>
    /**
     * Миниатюра картинки комментария (data URL) - только из байтов, что уже на этом компьютере:
     * облако ради телефона не качается. null - не картинка этой доски или её байтов здесь нет.
     */
    thumbnail: (place: TrackerPlace, fileId: string) => Promise<string | null>
    revision: () => number
    /** Правка доски (tracker:apply, ADR 0259): человек, как в окне. */
    apply: (place: TrackerPlace, op: TrackerOp) => Promise<TrackerOutcome>
    /** Карточку или колонку - в очередь сценариев (tracker:send). */
    send: (place: TrackerPlace, request: TrackerSendRequest) => Promise<TrackerSendOutcome>
  }
}

/**
 * Ручка календаря и трекера: Remote Control поднимается раньше них, и проводка IDE заполняет её
 * позже, как прогоны заданий. Пока sources нет - команды отказывают notSupported, а в инвентаре
 * нет номеров версий.
 */
export type PlanningPort = { sources: PlanningSources | null }

/** Где лежит карточка трекера кнопки open: проект IDE с её доской и сама карточка. */
export type InboxCard = { projectPath: string; cardId: string }

/** Уборка ленты (InboxTidyDesk) и возврат одного закрытого ею (InboxService.putBack). */
export type InboxTidySource = {
  view: () => InboxTidy | null
  start: () => void
  drop: () => void
  undo: () => void
  putBack: (itemId: string) => void
}

/**
 * Уведомления IDE для телефона (ADR 0245): та же лента и те же нажатия, что у вида окна
 * (InboxService) - со всеми его защитами (двойное нажатие, закрытие до ответа прогону).
 */
export type InboxSources = {
  /** Открытые, запланированные и недавно закрытые - новые первыми. */
  items: () => readonly InboxItem[]
  act: (request: InboxActRequest) => Promise<InboxOutcome>
  dismiss: (itemIds: readonly string[]) => InboxOutcome
  markRead: (itemIds: readonly string[]) => unknown
  /** Оценка пальцем (inbox:rate, ADR 0308); null - снять. */
  rate: (itemId: string, rating: InboxRating | null) => unknown
  /** Напоминание себе (inbox:remind окна, ADR 0259): заголовок, текст, когда показать. */
  remind: (request: InboxReminderRequest) => InboxOutcome
  /** Убрать закрытые из ленты (inbox:clearDone). */
  clearDone: () => unknown
  /** Уборка ленты ИИ (ADR 0290): та же, что у окна, - начатую с телефона окно видит, и наоборот. */
  tidy: InboxTidySource
  /**
   * Карточка по ссылке или номеру кнопки open (InboxCards.find): на чьей доске она лежит. Ищется
   * по проектам её пространства - доску проекту, у которого её нет, чтение не заводит. null - её
   * нет на досках этой машины.
   */
  cardOf: (reference: string, projectPath: string) => Promise<InboxCard | null>
}

/**
 * Ручка уведомлений: задания и лента поднимаются после Remote Control, проводка заполняет sources
 * позже, как календарь и трекер. revision - номер перемены ленты: своего счётчика у ленты нет, его
 * растит RemoteService.inboxChanged. Пока sources нет - команды отказывают, а в инвентаре нет поля.
 */
export type InboxPort = { sources: InboxSources | null; revision: number }

/** Живая картинка (LiveDesk) и записи - те же, что у окна; shrink - кадр под телефон. */
export type LivePort = {
  desk: Pick<LiveDesk, 'watch'>
  recordings: Pick<RecordingStore, 'ofChat' | 'projectOf' | 'map' | 'read'>
  shrink: (jpeg: Uint8Array) => Uint8Array
}

export type BridgePorts = {
  panels: PanelsPort
  scenarios: ScenariosPort
  tasks: TasksPort
  workspace: WorkspacePort
  pictures: PicturesPort
  search: SearchPort
  accounts: AccountsPort
  connectors: ConnectorsPort
  voice?: VoicePort | undefined
  /** Календарь и трекер (ADR 0232); нет - IDE без них (тест моста). */
  planning?: PlanningPort | undefined
  /** Уведомления IDE (ADR 0245); нет - IDE без них (тест моста). */
  inbox?: InboxPort | undefined
  /** Задания, хранилище, git и Computer Use (ADR 0259-0261); нет - IDE без них (тест моста). */
  desk?: DeskPort | undefined
  /** Живая картинка работы ИИ и её записи (ADR 0310, 0311); нет - IDE без них (тест моста). */
  live?: LivePort | undefined
}
