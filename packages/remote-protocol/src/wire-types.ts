/**
 * Что IDE показывает телефону - формы данных протокола v1. Здесь нет путей на диске: проект на
 * проводе - ключ (`p-` и хеш пути, project-key.ts), где он лежит, знает только IDE. Путь в
 * тексте заменён метками папок (placeholders.ts). Провайдер назван в каждой записи: Claude
 * Code (`claude`), Codex (`codex`), открытые модели (`opencode`) - телефон рисует любого по этим
 * же формам, а незнакомого показывает его id.
 */

import type { UsageWire } from './machine-wire-types'

/** Как телефон читает разговор: свободен, идёт ход, ждёт человека (разрешение, вопрос, план). */
export type ConversationStatus = 'idle' | 'running' | 'waiting-for-you'

export type WaitingKind = 'permission' | 'question' | 'plan'

/**
 * Чем кончился последний ход: none - ходов не было; interrupted - остановили; failed - ошибкой
 * API или лимитом; crashed - процесс провайдера умер посреди хода или не поднялся. Новый ход
 * снимает прошлый исход: пока он идёт, исход - done.
 */
export type ConversationOutcome = 'none' | 'done' | 'interrupted' | 'failed' | 'crashed'

/**
 * Модель провайдера: значение для запуска и подписи из каталога. fast - у модели есть быстрый
 * режим (переключатель разговора на телефоне виден только у неё); нет поля - не сказано.
 * efforts - уровни усилия, которые понимает модель (Codex, открытые модели); нет поля - уровни
 * провайдера.
 */
export type ProviderModel = {
  value: string
  label: string
  description: string
  fast?: boolean | undefined
  efforts?: string[] | undefined
}

/**
 * Пресет провайдера - кнопка под полем ввода окна (ADR 0096): имя, модель, усилие и режим одним
 * нажатием. null у модели и усилия - «по умолчанию» самого CLI, а не «как у новой вкладки»: так
 * пресет и уходит разговору. fast - быстрый режим пресета (ADR 0248); нет поля - IDE старше.
 */
export type ProviderPreset = {
  name: string
  model: string | null
  effort: string | null
  mode: string
  fast?: boolean | undefined
}

/**
 * Провайдер и что у него можно выбрать с телефона - у каждого свои модели, усилия и режимы.
 * Флаги после permissionModes - что провайдер умеет сверх разговора (ADR 0083): false - кнопки
 * нет и у окна, телефон её прячет, а команду IDE отказывает. Нет поля - IDE старше флагов: всё
 * как у Claude Code.
 */
export type ProviderCaps = {
  id: string
  label: string
  /** На месте ли (Claude Code найден на машине). */
  available: boolean
  /** Пусто - каталог ещё не спрашивали: телефон показывает «как в настройках». */
  models: ProviderModel[]
  efforts: string[]
  /**
   * Режимы разрешений провайдера, которые телефон может выбрать (ADR 0076: те же, что в меню
   * окна). Старая IDE называет только default, acceptEdits и plan.
   */
  permissionModes: string[]
  /**
   * Сообщение посреди хода модель читает на следующем шаге. false - агент слов посреди хода не
   * берёт (Kimi, Antigravity): «отправить сейчас» останавливает ход. Нет поля - IDE старше флага.
   */
  steering?: boolean | undefined
  /** Вопрос сбоку (/btw). */
  aside?: boolean | undefined
  /** Быстрый режим разговора. */
  fastMode?: boolean | undefined
  /** Остановить задачу разговора (субагента, фоновую команду), не трогая ход. */
  stopTask?: boolean | undefined
  /** Откат разговора к сообщению. */
  rewind?: boolean | undefined
  /** Что можно откатить: conversation, code, both; нет поля - все три. */
  rewindScopes?: string[] | undefined
  /**
   * Форк разговора в новой вкладке (ADR 0259): fork - целиком, forkAtMessage - и до сообщения
   * человека. Нет поля - IDE старше: форка с телефона нет.
   */
  fork?: boolean | undefined
  forkAtMessage?: boolean | undefined
  /**
   * Работает только в своём чате (ADR 0094: Antigravity на личном входе Google). Свой разговор
   * человека с телефона - можно; прогон сценария и час расписания с ним IDE откажет
   * (refused/chatOnly), и телефон показывает его в выборе погашенным. Нет поля - IDE старше
   * правила: можно всё.
   */
  chatOnly?: boolean | undefined
  /**
   * Пресеты, которые стоят кнопками под полем окна, по порядку кнопок (до трёх): телефон ставит
   * ими выбор нового разговора. Пусто - кнопок нет; нет поля - IDE старше пресетов.
   */
  presets?: ProviderPreset[] | undefined
}

/**
 * Возьмёт ли провайдер работу без человека, которую ставит телефон (прогон сценария, час
 * расписания): стоит на машине и не только для своего чата.
 */
export const takesUnattendedWork = (provider: Pick<ProviderCaps, 'available' | 'chatOnly'>) =>
  provider.available && provider.chatOnly !== true

export type ConversationSummary = {
  id: string
  provider: string
  title: string
  status: ConversationStatus
  outcome: ConversationOutcome
  /** С какого момента разговор в этом состоянии (мс, часы IDE). */
  since: number
  waiting: WaitingKind | null
  /**
   * Пустая вкладка «New chat»: ни сообщения, ни форка, ничего не идёт. Телефон таких в списке
   * не показывает - новый разговор начинают кнопкой. Нет поля - IDE старше или разговор начат.
   */
  blank?: boolean | undefined
  /** Вкладка закреплена в окне (ADR 0259). Нет поля - не закреплена или IDE старше. */
  pinned?: boolean | undefined
}

/** Очереди сценариев проекта коротко: открытые, идущие прогоны, прогоны с вопросом к человеку. */
export type QueuesSummary = {
  open: number
  running: number
  asking: number
  /**
   * Прогоны, которые работают сами: начинаются или идут и ни о чём не спрашивают. В running
   * стоят и прогоны на паузе и в упоре в лимит. Нет - IDE старше, работа - running минус asking.
   */
  working?: number | undefined
}

/** Задания по расписанию проекта коротко: прогоны, что работают сами (идут без вопроса). */
export type TasksSummary = { working: number }

export type InventoryProject = {
  /** Один и тот же, открыт проект или закрыт (project-key.ts). */
  key: string
  name: string
  /** Открыт вкладкой в IDE; недавний - только имя и его очереди (они живут на уровне IDE). */
  open: boolean
  conversations: ConversationSummary[]
  queues: QueuesSummary
  /** Нет - IDE старше: прогонов заданий она телефону не шлёт. */
  tasks?: TasksSummary | undefined
  /**
   * Режимы, в которых новый разговор этого проекта не начнётся, - по id провайдера, как меню новой
   * вкладки окна: bypass под запретом настроек проекта или после отказа CLI. Только у открытого
   * проекта; нет поля - IDE старше (телефон предлагает все, отказ IDE - последнее слово).
   */
  unavailableModes?: Record<string, string[]> | undefined
}

export type Machine = { label: string; ideVersion: string }

/**
 * Вопрос, на котором стоит ход. requestId -
 * то, на что отвечают: ответ на вопрос, которого уже нет, IDE отказывает кодом questionGone.
 *
 * truncated - IDE урезала что-то в вопросе, чтобы он влез в кадр (огромный файл, план), или
 * вопрос не влез вовсе и пришёл карточкой без полей. Это явный флаг, а не догадка по пометке в
 * тексте: телефон говорит, что показал не всё, а разрешить даёт, как и окно (ADR 0307).
 */
export type PendingWire =
  | {
      kind: 'permission'
      requestId: string
      toolName: string
      description: string
      reason: string
      input: unknown
      truncated: boolean
      /**
       * Что вызов сделает - общими словами всех провайдеров (ToolActionWire): команда, правка
       * файла, адрес. Нет поля - IDE старше: телефон читает вход по именам Claude Code.
       */
      action?: ToolActionWire | undefined
      /**
       * Как «разрешать и дальше» (ADR 0259): rule - правилом в настройках проекта, mode - режимом
       * этого разговора; null - так нельзя. Нет поля - IDE старше: только один раз.
       */
      alwaysKind?: 'rule' | 'mode' | null | undefined
    }
  | {
      kind: 'question'
      requestId: string
      questions: {
        question: string
        header: string
        options: { label: string; description: string }[]
        multiSelect: boolean
      }[]
      truncated: boolean
    }
  | { kind: 'plan'; requestId: string; plan: string; truncated: boolean }

/**
 * Панель сама продолжит разговор после лимита: когда (мс, часы IDE) и угадан ли срок (лимит
 * не сказал, когда сбросится). «Don't continue» снимает слова панели.
 */
export type CarryOnWire = { until: number; guess: boolean }

/**
 * Быстрый режим разговора: попросили ли его (fastMode) и что CLI сказал о нём в последний раз
 * (on, off, cooldown - пауза после лимита); null - ещё не говорил.
 */
export type FastWire = { asked: boolean; state: 'on' | 'off' | 'cooldown' | null }

/**
 * Разговор целиком - тому, кто его смотрит. Поля после context - с версии, где телефон умеет
 * очередь, быстрый режим и «Don't continue»: старая IDE их не шлёт, поэтому они необязательны.
 */
export type ConversationWire = ConversationSummary & {
  projectKey: string
  model: string | null
  effort: string | null
  permissionMode: string
  /** Модель, которую назвал провайдер в последний раз. */
  activeModel: string | null
  pending: PendingWire | null
  pendingCount: number
  /**
   * Сообщения в очереди. text - словами человека: вложения поля (карточка трекера, кусок файла)
   * подписью чипа, а не тегом для модели (ADR 0234); действия над ними - по id.
   */
  queue: { id: string; text: string; imageCount: number }[]
  turnStartedAt: number | null
  workStartedAt: number | null
  workPausedMs: number
  /** Почему разговор не идёт - код провайдера (cli-not-found, start-failed…); null - идёт. */
  error: string | null
  context: { tokens: number; window: number }
  /** Человек нажал Stop (мс), а ход ещё идёт: телефон предлагает погасить процесс. */
  stopRequestedAt?: number | null | undefined
  /** Почему очередь стоит, хотя разговор свободен: paused, reopened, blocked; null - не держат. */
  queueHold?: string | null | undefined
  carryOn?: CarryOnWire | null | undefined
  fast?: FastWire | undefined
  /**
   * Режимы, которые окно IDE гасит этому разговору в меню MODE (ADR 0076): bypass - запрет
   * настроек проекта или отказ CLI, auto - отказ CLI на модели разговора. Нет поля - IDE старше:
   * телефон предлагает все, отказ IDE - последнее слово.
   */
  unavailableModes?: string[] | undefined
  /**
   * Лимиты аккаунта, на котором идёт разговор, - окна его провайдера (пять часов, неделя), как
   * кольца под полем окна IDE. null - цифр нет (не вошёл, ещё не узнали, у провайдера лимитов
   * нет); нет поля - IDE старше.
   */
  usage?: UsageWire | null | undefined
  /**
   * Знак записей работы ИИ в этом разговоре (ADR 0311): сменился - телефон перечитывает их
   * (recordings.list). Нет поля - IDE старше или записей нет.
   */
  recordings?: string | undefined
}

/**
 * Что делает вызов инструмента - общими словами для всех провайдеров (ADR 0083): по нему
 * телефон рисует строку вызова и вопрос разрешения, а не по имени инструмента, которое у
 * каждого провайдера своё (Bash у Claude Code, shell у Codex). Это вид действия ленты IDE без
 * диффа по входу: правка приходит своим результатом. path у search и mcp - папка или путь из
 * входа, не файл; todo - служебный вызов списка задач. Незнакомый вид (IDE новее телефона) -
 * строка по имени, как у IDE без вида действия.
 */
export type ToolActionWire =
  | { kind: 'read'; path: string; line: number | null }
  | { kind: 'search'; pattern: string; path: string }
  | { kind: 'edit'; path: string }
  | { kind: 'write'; path: string; lines: number }
  | { kind: 'command'; command: string; description: string }
  /** Наблюдатель: команда оболочки или адрес сокета (одно из двух). Телефон постарше - по имени. */
  | { kind: 'monitor'; command: string; url: string; description: string }
  | { kind: 'web'; target: string }
  | { kind: 'mcp'; server: string; tool: string; target: string; path: string }
  | { kind: 'skill'; skill: string; args: string }
  | { kind: 'agent'; agent: string; description: string; prompt: string; workflow: boolean }
  | { kind: 'plan'; plan: string }
  | { kind: 'question'; questions: string[] }
  | { kind: 'todo' }
  | { kind: 'other'; target: string; path: string }

/**
 * Элемент ленты - тот, что собирает IDE для своей панели (сообщение, ответ, вызов
 * инструмента, итог хода…): `kind` говорит вид, остальные поля - по виду. У вызова
 * инструмента - и `action` (ToolActionWire; нет - IDE старше). У сообщения человека `text` -
 * словами, как он видел его в поле: вложения подписью чипа, а не тегом для модели (ADR 0234).
 * Длинные строки дорога до телефона режет и говорит об этом в самом тексте.
 */
export type FeedItemWire = { id: string; kind: string } & Record<string, unknown>

/**
 * Элемент, не влезший в кадр и урезанным: карточка с id, видом, `stub: true` и только простыми
 * полями своего вида (состояние, имя, короткий текст), без вложенных. Телефон рисует её
 * карточкой «слишком большой для телефона», а не элементом своего вида.
 */
export type FeedStubWire = { id: string; kind: string; stub: true } & Record<
  string,
  string | number | boolean | null
>

export const isFeedStub = (item: FeedItemWire): item is FeedStubWire => item['stub'] === true

/**
 * Сколько шагов внутри вызова субагента: id вызова - число. Шаги, чей вызов есть в ленте IDE,
 * на телефон не идут: телефон рисует их числом на строке вызова, и сотни шагов долгого
 * субагента вытесняли бы из снимка и страницы сами строки. Счёт - по всей ленте IDE, а не по
 * тому, что влезло в кадр. Нет поля - IDE постарше: шаги идут элементами, телефон считает сам.
 */
export type FeedStepsWire = Record<string, number>

export type FeedTaskWire = { id: string; subject: string; activeForm: string; state: string }

export type QueueItemWire = {
  id: string
  scenarioId: string
  scope: string
  scenarioName: string
  inputs: Record<string, string>
  provider: string
  addedAt: number
  runId: string
  state: 'waiting' | 'running' | 'done' | 'failed' | 'stopped' | 'skipped'
  refusal: string | null
  /** Пометка - карточка трекера без сценария: очередь проходит мимо, телефон показывает её бледной. */
  placeholder?: boolean
}

export type QueueWire = {
  id: string
  projectKey: string
  /**
   * Имя проекта для доски всех очередей: очередь переживает и закрытие проекта, и его уход из
   * недавних - а в инвентаре только открытые и недавние. Имя, не путь.
   */
  projectName: string
  name: string
  createdAt: number
  closedAt: number
  workdir: { kind: 'project' } | { kind: 'worktree'; gitBranch: string; removed: boolean }
  items: QueueItemWire[]
  stopAfterItemId: string
  hold: { reason: string; itemId: string; at: number } | null
  /**
   * Рабочие часы очереди - окно по дням недели в местном времени машины; null - работает в
   * любое время. Нет поля - IDE старше рабочих часов.
   */
  hours?: { from: number; to: number; days: number[] } | null | undefined
  /** Спит вне рабочих часов и проснётся в until (часы IDE); null или нет поля - не спит. */
  nap?: { until: number; runId: string } | null | undefined
  /**
   * Ждёт своей очереди к папке проекта (ADR 0128 IDE): кто её держит и сколько очередей впереди.
   * null - не ждёт; нет поля - IDE старше ожидания папки (её очереди в папке не ждут друг друга).
   */
  wait?: QueueWaitWire | null | undefined
}

/**
 * Очередь, что держит папку проекта: её имя и, если она стоит на недоделанном, - его сценарий
 * (пусто - её работа идёт). Имя, а не только id: держатель мог не попасть в снимок телефона.
 */
export type QueueHolderWire = { queueId: string; name: string; unfinished: string }

export type QueueWaitWire = { holders: QueueHolderWire[]; ahead: number }

export type RoadmapStopWire = { state: string; stage: number; pass: number; title: string }

export type RunLimitWire = { account: string; window: string; until: number; reason: string }

export type RunSummaryWire = {
  id: string
  projectKey: string
  provider: string
  queueId: string
  itemId: string
  scenarioId: string
  scenarioName: string
  startedAt: number
  finishedAt: number
  state: string
  total: number
  done: number
  failure: string
  cost: number
  stageTitle: string
  at: string
  /** Что прогон спрашивает у человека; пусто - не спрашивает. */
  asking: string
  roadmap: RoadmapStopWire[]
  limit: RunLimitWire | null
  /** Отмечен звёздочкой в истории прогонов; нет поля - IDE старше этой отметки. */
  starred?: boolean | undefined
  /**
   * Кто вёл прогон: ide или acc (плагин ACC в JetBrains - его прогон IDE только показывает:
   * ни звезды, ни удаления, ни продолжения). Нет поля - IDE старше: прогон её.
   */
  origin?: string | undefined
  /**
   * Учёт времени работы, как в IDE (мс): idle - промежутки между концом и «продолжить», rested
   * - паузы, вопросы человеку и сон компьютера, restingSince - начало идущей паузы (0 - не стоит). Время работы
   * прогона - от startedAt до конца (или сейчас) без них. Нет полей - IDE старше: без вычетов.
   */
  idle?: number | undefined
  rested?: number | undefined
  restingSince?: number | undefined
}

export type RunStepWire = {
  key: string
  stageId: string
  pass: number
  title: string
  state: string
  startedAt: number
  finishedAt: number
  said: string
  summary: string
  verdict: string
  failure: string
  error: string
  cost: number
  /** Сколько шаг стоял на паузах, вопросах человеку и во сне компьютера (мс); нет поля - IDE старше. */
  rested?: number | undefined
}

export type RunNoteWire = {
  at: number
  stepKey: string
  text: string
  who: string
  /**
   * Слова человека дошли до головы (мс, часы IDE); 0 - ждут, пока голова освободится. Нет поля -
   * IDE старше: телефон не знает и молчит.
   */
  deliveredAt?: number | undefined
}

/**
 * Вопрос прогона человеку. stepKey и askedAt - его опознание: ответ телефона несёт их, и IDE
 * отказывает (questionGone), если стоит уже другой вопрос. truncated - подробности урезаны
 * (движком или дорогой до телефона): телефон говорит об этом, а разрешить даёт (ADR 0307).
 */
export type RunQuestionWire = {
  stepKey: string
  title: string
  tool: string
  detail: string
  options: string[]
  askedAt: number
  truncated: boolean
}

/** Прогон целиком - тому, кто его смотрит: дорожка, шаги, вопрос головы. */
export type RunWire = Omit<RunSummaryWire, 'done' | 'stageTitle' | 'at' | 'asking' | 'roadmap'> & {
  stages: { id: string; title: string }[]
  steps: RunStepWire[]
  notes: RunNoteWire[]
  question: RunQuestionWire | null
  error: string
  answering: boolean
  inputs: Record<string, string>
}

/** Сценарий на полке - чтобы запустить его с телефона: имя и что спросить перед стартом. */
export type ShelfScenarioWire = {
  id: string
  scope: 'project' | 'user'
  name: string
  inputs: { id: string; name: string; label: string; placeholder: string; required: boolean }[]
}

/**
 * Прошлый разговор проекта у провайдера (у Claude Code - транскрипт CLI): открыть его - вкладка в
 * IDE, а телефону - обычный разговор. isOpen - уже открыт вкладкой.
 */
export type HistoryEntryWire = {
  sessionId: string
  title: string
  updatedAt: number
  isOpen: boolean
}

/**
 * Разговор, который открыли с телефона (conversation.new, conversation.openHistory): id его
 * вкладки в IDE - на него телефон и переходит.
 */
export type OpenedConversationWire = { conversationId: string }

/** История проекта на телефон: свежие сверху, сколько влезло в кадр; more - есть ещё старее. */
export type HistoryWire = { entries: HistoryEntryWire[]; more: boolean }

/**
 * Страница ленты выше того, что у телефона (conversation.earlier): строки перед before по
 * порядку, сколько влезло в кадр, и счёт шагов их вызовов субагентов (FeedStepsWire).
 * hasEarlier - выше этой страницы есть ещё; тогда строка на странице есть хотя бы одна.
 */
export type FeedPageWire = {
  items: FeedItemWire[]
  steps?: FeedStepsWire | undefined
  hasEarlier: boolean
}

/**
 * Картинка сообщения для просмотра на телефоне (conversation.image): data URL. Целиком она
 * весит мегабайты, а ответ - один кадр: не влезла - IDE уменьшает её (JPEG по длинной стороне),
 * и reduced это говорит. Оригинал остаётся в IDE.
 */
export type MessageImageWire = { dataUrl: string; reduced: boolean }
