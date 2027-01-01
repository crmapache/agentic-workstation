/**
 * Лента разговора панели провайдера: то, что окно рисует сверху вниз. Собирает её главный
 * процесс из потока CLI (сборщик ленты у каждого драйвера), окно только показывает - разбора
 * протокола в окне нет (ADR 0009, 0083).
 */

import type { EditorRef, MessageDraft } from './message-draft'
import type { CarryOnReason } from './panel-extras'
import type { VoiceMark } from './voice'

/** Кусок диффа правки, как его отдаёт CLI (`structuredPatch`). */
export type PatchHunk = {
  oldStart: number
  oldLines: number
  newStart: number
  newLines: number
  /** Строки с префиксом: «+» добавлена, «-» удалена, пробел - контекст. */
  lines: string[]
}

/** Чем закончился вызов инструмента. Текст длинного вывода обрезан. */
export type ToolResult = {
  text: string
  isError: boolean
  /** Вывод не влез и обрезан: в ленте пометка, что показано не всё. */
  truncated: boolean
  /** Bash: потоки отдельно, чтобы stderr показать своим цветом. */
  stdout?: string | undefined
  stderr?: string | undefined
  /** Edit, MultiEdit, Write поверх существующего файла: что поменялось. */
  patch?: PatchHunk[] | undefined
  /**
   * Точные строки правки: по всему диффу CLI (дифф для показа может быть обрезан), у
   * созданного файла - строки его содержимого (CLI шлёт ему пустой дифф). Это готовое число,
   * а не вывод из текста, поэтому оно переживает и обрезку дороги до телефона. Нет - CLI
   * диффа не прислал вовсе или правка большая (`uncounted`).
   */
  changeCounts?: { added: number; removed: number } | undefined
  /**
   * CLI правку применил, а дифф не прислал (большой файл, `contentNotInModelContext`): строк
   * не посчитать, и это не «ноль строк». Окно и телефон пишут «±», как список файлов хода.
   */
  uncounted?: boolean | undefined
  /** Write создал файл, а не переписал существующий. */
  created?: boolean | undefined
}

/**
 * running - идёт; done и error - вернулся результат; denied - человек или правило не
 * разрешили; interrupted - ход кончился (остановили, процесс упал), а результата нет.
 */
export type ToolStatus = 'running' | 'done' | 'error' | 'denied' | 'interrupted'

/** Вход инструмента - как его прислала модель: для подробностей, решения окно берёт из ToolAction. */
export type ToolInput = Record<string, unknown>

/**
 * Что делает вызов - общими словами для всех провайдеров (ADR 0083). Ставит драйвер, когда
 * переводит поток своего CLI; окно рисует чип, цель, карточку правки, субагента и вопрос
 * разрешения по нему, а не по имени инструмента. preview - дифф по входу, пока провайдер не
 * прислал свой (вопрос разрешения, прерванный ход); todo - служебный вызов списка задач, его
 * лента не рисует. path у search и mcp - папка или путь из входа, не файл для ссылки.
 */
export type ToolAction =
  | { kind: 'read'; path: string; line: number | null }
  | { kind: 'search'; pattern: string; path: string }
  | { kind: 'edit'; path: string; preview: PatchHunk[] }
  | { kind: 'write'; path: string; preview: PatchHunk[]; lines: number }
  | { kind: 'command'; command: string; description: string }
  /**
   * Наблюдатель (Monitor у Claude Code): каждая строка вывода команды или кадр WebSocket будит
   * агента. Задано одно из двух - command или url.
   */
  | { kind: 'monitor'; command: string; url: string; description: string }
  | { kind: 'web'; target: string }
  | { kind: 'mcp'; server: string; tool: string; target: string; path: string }
  | { kind: 'skill'; skill: string; args: string }
  /**
   * Субагент или флот: agent - тип субагента, у флота - имя прогона; пусто - не известен (у
   * Codex типа нет, вызов ещё пишется). Слова «agent» на его месте не бывает (ADR 0225).
   */
  | { kind: 'agent'; agent: string; description: string; prompt: string; workflow: boolean }
  | { kind: 'plan'; plan: string }
  | { kind: 'question'; questions: string[] }
  | { kind: 'todo' }
  /**
   * Артефакт агента (Antigravity: план, отчёт, список задач - файл в папке разговора): описание
   * и путь; review - агент ждёт отзыва человека (ADR 0092).
   */
  | { kind: 'artifact'; path: string; summary: string; review: boolean }
  | { kind: 'other'; target: string; path: string }

export type ToolActionKind = ToolAction['kind']

type FeedItemBase = {
  id: string
  /**
   * Вызов субагента (Task / Agent), внутри которого это случилось. null - верхний
   * уровень разговора. Окно прячет такие элементы внутрь карточки субагента.
   */
  parentToolUseId: string | null
}

/**
 * Картинка в сообщении человека для ленты: только миниатюра (JPEG data URL), пустая -
 * миниатюру сделать не вышло. Рисует их телефон: под пальцем нет наведения. Окно IDE
 * показывает картинку чипом с превью под курсором (как в ACC), миниатюр не рисует. Сама
 * картинка - по запросу agent:getImage, по её номеру.
 */
export type FeedImage = { thumbnail: string }

/** Сообщение человека. */
export type UserFeedItem = FeedItemBase & {
  kind: 'user'
  text: string
  /** Когда отправлено (мс): из транскрипта или момент отправки. 0 - неизвестно. */
  time: number
  images: FeedImage[]
  /**
   * Написано посреди хода: CLI кладёт его между шагами чужого хода, чистого «до» у
   * него нет - откатываться и форкать отсюда нельзя.
   */
  steering: boolean
  /** Куски сообщения из поля (чипы, цитаты) - у отправленного из этого окна; нет - только текст. */
  draft?: MessageDraft | undefined
  /** Что было открыто в редакторе и ушло модели заметкой: строка под сообщением. */
  editor?: EditorRef | undefined
  /**
   * Написала панель, а не человек (продолжение оборванной работы): подпись PANEL с
   * причиной; unknown - причина из более новой версии, за неё не ручаемся.
   */
  auto?: CarryOnReason | 'unknown' | undefined
  /** Сказано голосом в звонке (ADR 0104): значок микрофона у сообщения. */
  voice?: VoiceMark | undefined
}

/** Текст ответа модели. Пока идёт поток, текст растёт, streaming - true. */
export type AssistantFeedItem = FeedItemBase & {
  kind: 'assistant'
  text: string
  streaming: boolean
}

/**
 * Размышления. У текущих моделей текст скрыт (пустой блок с подписью), тогда виден
 * только счёт токенов.
 */
export type ThinkingFeedItem = FeedItemBase & {
  kind: 'thinking'
  text: string
  streaming: boolean
  /** Оценка токенов размышления от CLI. 0 - неизвестно. */
  tokens: number
}

/**
 * Почему вызов закрыт без результата (как в ACC): replay - транскрипт не хранит его
 * результата; exited - процесс умер под ним; stopped - человек нажал «стоп»; turnEnded -
 * ход кончился, а вызов так и не отчитался; untracked - фоновая работа пережила процесс,
 * следить за ней больше некому; restarted - процесс заменили нарочно (аккаунт, MCP).
 */
export type ClosedReason = 'replay' | 'exited' | 'stopped' | 'turnEnded' | 'untracked' | 'restarted'

/** Вызов инструмента и его результат в одной карточке. id - tool_use_id. */
export type ToolFeedItem = FeedItemBase & {
  kind: 'tool'
  /** Имя инструмента у провайдера: подпись в шапке, когда своей цели у вызова нет. */
  name: string
  input: ToolInput
  action: ToolAction
  status: ToolStatus
  result: ToolResult | null
  /** Когда вызов начался и кончился (мс) - длительность справа в шапке. 0 - неизвестно. */
  startedAt: number
  endedAt: number
  /** У прерванного (status interrupted) - почему; иначе null. */
  closedReason: ClosedReason | null
  /** Задача CLI за вызовом (task_*): субагент, флот workflow, фоновая команда. Нет - не задача. */
  task?: CliTask | undefined
  /**
   * Модель ещё пишет вызов: поток его начал, а готового сообщения с ним нет (ADR 0225, 0226).
   * Инструмент не запущен; вход растёт по мере записи (у агента - весь, у остальных - цель: путь,
   * первая строка команды). Нет - вызов написан целиком.
   */
  drafting?: ToolDrafting | undefined
}

/**
 * Вызов, который модель пишет: lines - сколько строк содержимого уже написано (файл записи, новая
 * версия правки) - строка вызова считает их на глазах; 0 - считать нечего.
 */
export type ToolDrafting = { lines: number }

// --- Субагенты, флот workflow, фоновые команды (события task_* CLI) ---

/** Агент флота: в очереди, работает, готов, упал, снят рукой. */
export type FleetAgentState = 'queued' | 'running' | 'done' | 'failed' | 'skipped'

/** Агент флота workflow по отчёту CLI. Пустая строка и 0 - CLI не сказал. */
export type FleetAgent = {
  /** Номер в прогоне: по нему CLI сливает отчёт, по нему же открывают окно агента. */
  index: number
  label: string
  state: FleetAgentState
  /** Имя транскрипта агента на диске (agent-<agentId>.jsonl) - по нему читается его разговор. */
  agentId: string
  model: string
  /** Сколько шёл (мс), когда кончил; null - ещё идёт или неизвестно. */
  durationMs: number | null
  /** Когда начал (мс) - у идущего время считается от него; null - ещё в очереди. */
  startedAt: number | null
  tokens: number
  toolCalls: number
  /** Попытка, если не первая; 0 - первая. */
  attempt: number
  /** Продолженный прогон отдал его из журнала, а не гонял заново. */
  cached: boolean
  error: string
  /** Первые 400 символов задания и ответа - их режет сам CLI. */
  prompt: string
  result: string
}

/** Фаза прогона; index null - агенты вне phase(), они идут безымянной группой. */
export type FleetPhase = { index: number | null; title: string; agents: FleetAgent[] }

/** Флот workflow по последнему отчёту CLI (workflow_progress): фазы, агенты, log() скрипта. */
export type WorkflowFleet = {
  phases: FleetPhase[]
  log: string[]
  running: number
  done: number
  failed: number
  total: number
}

/** Чем кончилась задача: сама, с ошибкой, остановлена (рукой или вместе с процессом CLI). */
export type CliTaskOutcome = 'completed' | 'failed' | 'stopped'

/**
 * Шаг агента из task_progress: инструмент и что он делал словами CLI («Running Print word one»,
 * то же видно в списке задач самого CLI).
 */
export type AgentStep = {
  /** Вид действия по имени инструмента: по нему чип строки, как у вызова в ленте. */
  kind: ToolActionKind
  /** Имя инструмента у CLI: строка без слов CLI показывает его. */
  tool: string
  /** Что делал словами CLI; пусто - CLI сказал лишь описание самого агента. */
  activity: string
}

/**
 * Задача CLI за вызовом: субагент (Task, Agent или поднятый скиллом), флот workflow,
 * фоновая команда Bash, наблюдатель Monitor, будильник, который агент поставил себе (wakeup).
 * taskId - имя задачи у CLI, им её останавливают (stop_task); у будильника его нет.
 */
export type CliTask = {
  taskId: string
  kind: 'agent' | 'workflow' | 'command' | 'monitor' | 'wakeup'
  /** Ушла в фон: ход её не ждёт, конец придёт уведомлением. */
  background: boolean
  /** Когда CLI сообщил начало и конец (мс); 0 - ещё не было. */
  startedAt: number
  endedAt: number
  /** Чем занята сейчас - описание из task_progress. */
  activity: string
  /**
   * Шаги из task_progress - журнал агента, чьих строк лента не получила (продолженный агент,
   * чей первый запуск не нашёлся); старые срезаются, сколько срезано - trimmed.
   */
  steps: AgentStep[]
  trimmed: number
  /** Флот workflow; null - отчёта ещё не было или это не workflow. */
  fleet: WorkflowFleet | null
  /** null - ещё идёт. */
  outcome: CliTaskOutcome | null
  /** Итог словами CLI (summary уведомления). */
  summary: string
  /** Будильник: когда CLI разбудит агента (мс); activity - с чем разбудит. */
  dueAt?: number | undefined
}

/** Разговор агента флота с диска: задание, шаги, ответ. found false - файла нет. */
export type FleetTranscript = {
  found: boolean
  prompt: string
  steps: string[]
  output: string
  /** Ответ длиннее предела и обрезан. */
  truncated: boolean
}

/** Конец хода: сколько шёл и сколько стоил. */
/**
 * Почему откат или возврат файла не прошёл: строки хода с тех пор переписаны (changed),
 * файла, который ход правил, больше нет (missing), не прочитался или не записался (failed).
 */
export type ChangeRefusal = 'changed' | 'missing' | 'failed'

/** Файл, который поменял ход: строки и что с ним сделал человек. */
export type FileChange = {
  /** Полный путь, как у инструмента. */
  path: string
  /** Сумма по правкам хода; у созданного файла строк в нём - added минус removed. */
  added: number
  removed: number
  created: boolean
  /**
   * Цифры настоящие. false - правку посчитать нечем (CLI не прислал дифф большой правки,
   * копии нет): вместо цифр «±», кнопки нет.
   */
  counted: boolean
  /**
   * Главный процесс знает точный дифф хода по файлу: его можно откатить и вернуть.
   * Без диффа откат угадывал бы по вызову - кнопки нет.
   */
  undoable: boolean
  /** Человек откатил его (откат можно вернуть той же кнопкой). */
  reverted: boolean
  /** Отказ последнего нажатия: у откаченного - отказ возврата, файл остаётся откаченным. */
  refusal: ChangeRefusal | null
}

/** Кто остановил ход: человек (Stop) или панель ради переезда на другой аккаунт. */
export type StopReason = 'you' | 'account'

export type TurnFeedItem = FeedItemBase & {
  kind: 'turn'
  /**
   * Сколько шла работа. Ход, которым работа встала (нет хода и фоновых агентов), - время
   * всего запроса от сообщения человека без пауз на вопросы (как в ACC); промежуточный
   * ход и ход из транскрипта - цифра CLI за этот ход.
   */
  durationMs: number
  costUsd: number
  /** Ход закончился ошибкой API или лимитом, а не ответом. */
  isError: boolean
  /** Ход остановлен: человеком или панелью ради переезда на другой аккаунт. */
  interrupted: boolean
  /** Остановила панель, переводя разговор на другой аккаунт: «Stopped to switch account». */
  forAccount?: boolean | undefined
  /** Файлы, которые поменял ход, - и правками субагентов тоже. */
  changes: FileChange[]
  /**
   * Файлы хода можно откатить (те, что undoable): после этого хода ничего не написано.
   * Откат из-под следующего сообщения оставил бы агента работать по коду, которого уже
   * нет, а два живых списка один над другим читались бы как два решения.
   */
  revertable: boolean
}

/**
 * Служебная отметка в ленте. Текст из CLI (ошибка API) показывается как есть, свои
 * отметки окно переводит по коду.
 */
export type NoticeCode =
  /** Ход оборвался остановкой; detail «account» - его сняла панель ради переезда на аккаунт. */
  | 'interrupted'
  | 'start-failed'
  | 'process-exited'
  | 'cli-error'
  | 'not-logged-in'
  | 'rate-limited'
  /** Квота провайдера кончилась (у `agy` - на модель): detail - его слова. */
  | 'quota-exhausted'
  /** Провайдер отказал по своим условиям (Google: `403 TOS_VIOLATION`); повторять нельзя. */
  | 'terms-blocked'
  | 'rewound'
  | 'forked'
  /**
   * Под швом форка: его просили резать по сообщению, а сообщения в транскрипте не
   * нашлось - форк несёт разговор целиком (ACC feed.forkWhole).
   */
  | 'fork-whole'
  /** /clear: всё выше разговор больше не помнит. */
  | 'cleared'
  /** /status: id разговора (detail) и команда продолжить его в терминале. */
  | 'session'
  /** Быстрый режим не включился; detail - причина кодом CLI (fast_mode_disabled_reason). */
  | 'fast'
  /** Настройки репозитория перебивают выбранный аккаунт; detail - имена через запятую. */
  | 'outranked'
  /** Строка лога мода CLI: detail - его слова, subject - имя мода. */
  | 'mod'
  /** Выбранная модель не доехала: detail - что выбрали, subject - что отвечает. */
  | 'model-stuck'
  /** Конфиг коннекторов IDE не записался: этот процесс работает без них (ADR 0029). */
  | 'connectors-missing'
  /**
   * Харнес разговора сменился с прошлого запуска (ADR 0319): detail - project (личный слой отрезан)
   * или full (вернулся).
   */
  | 'harness-changed'
  /** Сколько из проектных инструкций Codex прочёл: detail - байты и предел через дробь. */
  | 'instructions-cut'
  /** Хуки проекта, которые Codex не запускает, пока человек их не одобрит: detail - сколько. */
  | 'hooks-waiting'
  /** CLI сам перешёл на другую модель (по подписи ответа): detail - откуда, subject - куда. */
  | 'model-swap'
  /**
   * Фоновая команда погибла с процессом CLI: detail - её имя, subject - почему ушёл процесс
   * (ClosedReason: restarted - перезапуск или переезд на аккаунт, exited - процесс кончился).
   */
  | 'command-lost'
  /** Наблюдатель Monitor погиб с процессом CLI: detail - его описание, subject - как у command-lost. */
  | 'monitor-lost'
  /** Будильник агента пропал с процессом CLI: detail - его срок (мс), subject - как у command-lost. */
  | 'wakeup-lost'
  /**
   * Отчёт фоновой задачи агента, которым агент сам начал ход (Kimi повторяет его в истории
   * словами человека): detail - что за задача, его словами; subject - чем кончилась (completed,
   * failed, lost, timed_out, killed).
   */
  | 'background-report'
  /** Голосовой звонок начался (ADR 0104): detail - откуда (desktop, phone). */
  | 'voice-started'
  /** Голосовой звонок кончился: detail - чем (VoiceCallEnd). */
  | 'voice-ended'
  /** Человек перебил ответ голосом: detail - что он успел услышать. */
  | 'voice-heard'
  /**
   * Реплика звонка не на его языке или неразборчивая (ADR 0138): агенту не ушла и его не прервала.
   * detail - что услышано.
   */
  | 'voice-aside'

/** Отметки голосового звонка (ADR 0104, 0138): их ставит звонок, а не сборщик ленты. */
export type VoiceNoticeCode = Extract<
  NoticeCode,
  'voice-started' | 'voice-ended' | 'voice-heard' | 'voice-aside'
>

export type NoticeFeedItem = FeedItemBase & {
  kind: 'notice'
  code: NoticeCode
  /**
   * Подробности от CLI: текст ошибки, код выхода; у forked - имя разговора-источника, у
   * session - id разговора.
   */
  detail: string
  /** Прочитано из транскрипта, а не случилось сейчас: кнопки действий у такой записи не нужны. */
  replayed: boolean
  /** forked: id сессии источника - имя в отметке открывает его. Пусто - не известен. */
  sourceSessionId?: string | undefined
  /** Второе значение отметки: имя мода (mod), модель, которая отвечает (model-stuck, model-swap). */
  subject?: string | undefined
  /**
   * cli-error: запрос отвергнут (400) из-за параметра выборки - его добавил шлюз или
   * прокси из настроек, а не панель. Под ошибкой - объяснение.
   */
  sampling?: boolean | undefined
}

/** Необязательные поля отметки, которые ставит сборщик ленты. */
export type NoticeExtra = Pick<NoticeFeedItem, 'sourceSessionId' | 'subject' | 'sampling'>

/**
 * Сжатие контекста (CONTEXT): пока идёт - pending и процент по часам, потом «до и после».
 * trigger null - CLI не сказал, руками или сам; токены 0 - цифр нет.
 */
export type CompactFeedItem = FeedItemBase & {
  kind: 'compact'
  pending: boolean
  startedAt: number
  trigger: 'manual' | 'auto' | null
  preTokens: number
  postTokens: number
  durationMs: number
}

/** Почему запрос к API повторяется: 429, 529, вход, прочее. */
export type RetryReason = 'rateLimited' | 'overloaded' | 'auth' | 'error'

/** Чем кончились повторы: прошёл, сдался, остановлен человеком. */
export type RetryOutcome = 'recovered' | 'failed' | 'stopped'

/** Повтор запроса к API (RETRY): попытка из скольких и когда следующая. */
export type RetryFeedItem = FeedItemBase & {
  kind: 'retry'
  pending: boolean
  reason: RetryReason
  attempt: number
  /** 0 - CLI не сказал предела. */
  maxRetries: number
  /** Когда пойдёт следующая попытка (мс). */
  retryAt: number
  startedAt: number
  outcome: RetryOutcome | null
  durationMs: number
}

/** CLI сам перевёл разговор на другую модель (MODEL) - с причиной его словами. */
export type ModelSwitchFeedItem = FeedItemBase & {
  kind: 'model'
  from: string
  to: string
  reason: string
}

/** Лимит подписки (LIMIT) или работа сверх него за доплату (EXTRA USAGE). */
export type LimitFeedItem = FeedItemBase & {
  kind: 'limit'
  state: 'limit' | 'extra'
  /** Какое окно кончилось («five_hour»…); пусто - CLI не сказал. */
  window: string
  /** Когда окно сбросится (мс); 0 - неизвестно. */
  resetsAt: number
}

/** Как кончилась команда «!»: идёт, отработала (код выхода рядом), упала на запуске, остановлена. */
export type ShellStatus = 'running' | 'done' | 'failed' | 'stopped'

/**
 * Команда, которую человек запустил из поля через «!»: её выполняет панель, а не
 * агент. Модель увидит команду и вывод вместе со следующим сообщением.
 */
export type ShellFeedItem = FeedItemBase & {
  kind: 'shell'
  command: string
  status: ShellStatus
  stdout: string
  stderr: string
  /** null - процесс не дошёл до выхода (не запустился, остановлен, идёт). */
  exitCode: number | null
  /** Вывод длиннее предела: показан конец. */
  truncated: boolean
}

export type FeedItem =
  | UserFeedItem
  | AssistantFeedItem
  | ThinkingFeedItem
  | ToolFeedItem
  | TurnFeedItem
  | NoticeFeedItem
  | ShellFeedItem
  | CompactFeedItem
  | RetryFeedItem
  | ModelSwitchFeedItem
  | LimitFeedItem

export type FeedItemKind = FeedItem['kind']

export type TaskState = 'pending' | 'in_progress' | 'completed'

/** Задача из списка, который ведёт модель (TodoWrite, TaskCreate, TaskUpdate). */
export type TaskEntry = {
  id: string
  subject: string
  /** Как задача звучит, пока над ней работают: «Running tests». */
  activeForm: string
  state: TaskState
}

/** Ступень задачи в списке на экране: сделанные выше идущей, идущая выше ждущих. */
const PROGRESS_STEP: Record<TaskState, number> = { completed: 0, in_progress: 1, pending: 2 }

/**
 * Список задач для экрана - по ходу работы: сделанные, идущая, ждущие; внутри ступени - в
 * порядке модели. Модель берётся за задачи вразнобой (начала с четвёртой), а список всё равно
 * читается сверху вниз и не крутится посреди ждущих (просьба владельца). Ведёт список модель -
 * порядок меняет только показ: панель IDE и телефон.
 */
export const tasksByProgress = (tasks: readonly TaskEntry[]): TaskEntry[] =>
  [...tasks].sort((a, b) => PROGRESS_STEP[a.state] - PROGRESS_STEP[b.state])

/** Лента целиком: ответ на запрос ленты разговора. */
export type ConversationFeed = {
  conversationId: string
  items: FeedItem[]
  tasks: TaskEntry[]
  /**
   * Выше загруженного в транскрипте есть ещё: над лентой метка «load earlier messages»
   * (страницы, agent:loadEarlier). false - начало разговора уже в ленте.
   */
  hasEarlier: boolean
}

/** Изменение ленты: новые и обновлённые элементы по id, убранные откатом. */
export type FeedPatch = {
  conversationId: string
  upserts: FeedItem[]
  /** id убранных элементов (откат разговора). */
  removes?: string[] | undefined
  /** Список задач целиком, если он поменялся. */
  tasks?: TaskEntry[] | undefined
  /** Поменялось, есть ли что подгружать выше (/clear, откат). */
  hasEarlier?: boolean | undefined
}
