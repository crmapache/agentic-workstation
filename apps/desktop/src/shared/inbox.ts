import type { Question, QuestionAnswers } from './conversation'
import type { InboxTidy, InboxTidied } from './inbox-tidy'
import type { ProviderId } from './providers'

/**
 * Уведомления IDE (ADR 0069) - одно место, куда приходит всё, что ждёт человека: вопросы и
 * разрешения прогонов заданий, их отчёты и сбои, сообщения и напоминания, которые прислал
 * ИИ инструментом notify. Кнопка в уведомлении - действие: ответ, разрешение, открыть файл.
 */

/**
 * Что за уведомление. question, permission, plan - прогон задания стоит и ждёт ответа;
 * report и failure - прогон кончился; message и reminder - прислал ИИ (reminder - на время).
 */
export type InboxKind =
  'question' | 'permission' | 'plan' | 'report' | 'failure' | 'message' | 'reminder'

/** Ждёт ответа: без него прогон стоит. */
export const ASKING_KINDS: readonly InboxKind[] = ['question', 'permission', 'plan']

/**
 * Кнопка уведомления.
 * - reply - слова в разговор, приславший уведомление (value - что сказать; пусто - подпись);
 * - open - открыть адрес (http, https) или файл и папку машины (value);
 * - dismiss - закрыть уведомление;
 * - allow, deny - ответ на разрешение прогона; approve, revise - на план; answer - ответ на
 *   вопросы AskUserQuestion (выбранное - в answers нажатия);
 * - showRun - открыть прогон в виде заданий; openChat - разговор прогона вкладкой панели;
 * - runAgain - тот же запуск заново; resume - продолжить прерванный разговор прогона;
 * - showCalendar - открыть календарь звонков (накладка, ADR 0114);
 * - syncCalendar - прочитать все календари и открыть календарь (утро без синка, ADR 0116);
 * - openVault - открыть запись хранилища, которую ИИ просит заполнить (value - id записи, ADR 0260);
 * - run - действие, которое не зависит от приславшего разговора (ADR 0243): запустить задание
 *   проекта с текстом или отправить карточку трекера в очередь её сценария (цель - `run`).
 */
export type InboxActionKind =
  | 'reply'
  | 'open'
  | 'dismiss'
  | 'allow'
  | 'deny'
  | 'approve'
  | 'revise'
  | 'answer'
  | 'showRun'
  | 'openChat'
  | 'runAgain'
  | 'resume'
  | 'showCalendar'
  | 'syncCalendar'
  | 'openVault'
  | 'run'

/**
 * Цель кнопки run (ADR 0243): задание проекта уведомления (text - слова человека к заданию,
 * дописанные к ним в поле ответа) или карточка трекера - в очередь её сценария.
 */
export type InboxRunTarget =
  { kind: 'task'; taskId: string; text: string } | { kind: 'card'; cardId: string }

/** Кнопка; label пуст - подпись по виду кнопки даёт окно (i18n). run - цель кнопки run. */
export type InboxAction = {
  id: string
  kind: InboxActionKind
  label: string
  value: string
  primary: boolean
  run: InboxRunTarget | null
}

/**
 * Как громко (ADR 0243): attention - выделено, баннер ОС, звук и пуш на телефон; normal - карточка,
 * баннер и звук; quiet - только в ленте уведомлений, без всплывающей карточки, баннера и звука.
 */
export type InboxLevel = 'attention' | 'normal' | 'quiet'

export const INBOX_LEVELS: readonly InboxLevel[] = ['attention', 'normal', 'quiet']

/**
 * Оценка человека (ADR 0308): up - уведомление полезное, down - отвлекло зря. По оценкам он потом
 * просит ИИ настроить уведомления; сама по себе оценка ничего не закрывает и не глушит.
 */
export type InboxRating = 'up' | 'down'

export const INBOX_RATINGS: readonly InboxRating[] = ['up', 'down']

/**
 * Что стало с запуском, который начала кнопка run (ADR 0243): ждёт конца идущего прогона,
 * идёт, кончился (готово, сбой, остановлен), проверка не нашла нового, карточка ушла в очередь.
 */
export type InboxProgressState =
  'queued' | 'running' | 'done' | 'failed' | 'stopped' | 'quiet' | 'sent'

export type InboxProgress = { state: InboxProgressState; runId: string; at: number }

/** Откуда уведомление: прогон задания, разговор панели или ни то ни другое. */
export type InboxOrigin =
  | { kind: 'task'; taskId: string; runId: string }
  | { kind: 'chat'; provider: ProviderId; conversationId: string; sessionId: string }
  | { kind: 'none' }

export type InboxTone = 'info' | 'attention' | 'success' | 'danger'

export type InboxItem = {
  id: string
  kind: InboxKind
  tone: InboxTone
  title: string
  /** Markdown. */
  body: string
  /** Задание или иное, от чьего имени: имя задания, имя вкладки разговора. */
  source: string
  projectPath: string
  origin: InboxOrigin
  actions: InboxAction[]
  /** Вопросы AskUserQuestion (kind question). */
  questions: Question[]
  /** Разрешение: что за инструмент и что именно (команда, файл). Сбой - подробность CLI. */
  tool: string
  detail: string
  /**
   * Просьба урезана - подробность разрешения или план: здесь только начало, целиком она в прогоне.
   * Кнопок это не гасит ни в окне, ни на телефоне (ADR 0307).
   */
  detailCut: boolean
  /** Сбой прогона кодом (TaskFailure): текст причины даёт окно. */
  reason: string
  /** Управляющий запрос CLI, на который это ответ (вопросы прогона). */
  requestId: string
  createdAt: number
  /** Когда показать; позже «сейчас» - запланировано (напоминание). */
  deliverAt: number
  /** Когда показано (карточка, звук, баннер ОС); 0 - ещё нет: срок не пришёл или IDE была закрыта. */
  arrivedAt: number
  /** 0 - не прочитано. */
  readAt: number
  /** 0 - открыто; иначе закрыто (ответ, кнопка, крестик, вопрос снят). */
  doneAt: number
  /** Чем закрыто: подпись нажатой кнопки или слово (dismissed, answered, withdrawn, tidied). */
  outcome: string
  /** Закрыла уборка ИИ (ADR 0290): почему и как вернуть; null - закрыто не ею или открыто. */
  tidied: InboxTidied | null
  /** Человек вернул его после уборки: следующая его не трогает. */
  keep: boolean
  /**
   * Ключ замены (ADR 0243): новое уведомление с тем же ключом в том же проекте встаёт на место
   * прежнего, а не рядом. Пусто - без ключа.
   */
  key: string
  /** Тихое: только в ленте - без карточки в углу окна, баннера ОС, звука и пуша. */
  quiet: boolean
  /** Ход запуска, который начала кнопка run этого уведомления; null - не начинали. */
  progress: InboxProgress | null
  /** Оценка этого показа; новое содержимое под тем же ключом - снова без оценки. */
  rating: InboxRating | null
}

export type InboxState = {
  /** Открытые, запланированные и недавно закрытые - новые первыми. */
  items: InboxItem[]
  /** Уборка ленты ИИ (ADR 0290): идёт, кончилась или отказ; null - показывать нечего. */
  tidy: InboxTidy | null
}

/** Нажатие кнопки: text - свои слова (ответ, замечание к плану), answers - ответ на вопросы. */
export type InboxActRequest = {
  itemId: string
  actionId: string
  text: string
  answers: QuestionAnswers | null
}

/** Отказ главного процесса словом, на которое у окна есть текст. */
export type InboxCode =
  | 'itemGone'
  | 'actionGone'
  | 'runGone'
  | 'runBusy'
  /** Задания, которое запускает кнопка run, больше нет. */
  | 'taskGone'
  /** Прогон задания идёт, и его очередь полна (ADR 0243). */
  | 'queueFull'
  | 'chatGone'
  | 'openFailed'
  /** Карточки трекера, которую открывает кнопка, нет на доске. */
  | 'cardGone'
  /** Карточку не отправить в очередь: у неё нет сценария, очередь не встала. */
  | 'sendFailed'
  | 'notWritten'
  | 'badTime'
  | 'noTitle'
  | 'failed'

export type InboxOutcome = { ok: true; state: InboxState } | { ok: false; code: InboxCode }

/** Напоминание самому себе из окна - без ИИ. */
export type InboxReminderRequest = { title: string; body: string; deliverAt: number }

/** Как громко оно пришло: тихое - тихое при любом тоне. */
export const levelOf = (item: InboxItem): InboxLevel =>
  item.quiet ? 'quiet' : item.tone === 'attention' ? 'attention' : 'normal'

/** Видно ли уже (показано) и не закрыто. */
export const isInboxOpen = (item: InboxItem): boolean => item.doneAt === 0 && item.arrivedAt > 0

/** Ждёт своего срока: напоминание, которое ещё не показано. */
export const isInboxScheduled = (item: InboxItem): boolean =>
  item.doneAt === 0 && item.arrivedAt === 0

/** Ждёт ли ответа: вопрос прогона, который ещё открыт. */
export const isInboxAsking = (item: InboxItem): boolean =>
  item.doneAt === 0 && ASKING_KINDS.includes(item.kind)

/**
 * Сколько ждёт человека - число на иконке вида: вопросы прогонов и всё непрочитанное
 * открытое. Прочитанный отчёт счёт не держит, вопрос держит, пока на него не ответили.
 */
export const inboxCount = (state: Pick<InboxState, 'items'>): number =>
  state.items.filter((item) => isInboxOpen(item) && (isInboxAsking(item) || item.readAt === 0))
    .length

/**
 * Может ли уборка ИИ закрыть это уведомление (ADR 0290): показанное и открытое. Не трогает она то,
 * что стоит без человека: вопрос, разрешение и план (закрыть их - отказать прогону), просьбу вписать
 * значения в хранилище (заполненную IDE закрывает сама) - и то, что человек сам вернул после уборки.
 */
export const canTidy = (item: InboxItem): boolean =>
  isInboxOpen(item) &&
  !isInboxAsking(item) &&
  !item.keep &&
  !item.actions.some((action) => action.kind === 'openVault')

/** Где уведомление сейчас: ждёт своего срока, на виду, закрыто. Этими словами его видит модель. */
export type InboxItemState = 'scheduled' | 'open' | 'done'

export const inboxStateOf = (item: InboxItem): InboxItemState =>
  item.doneAt !== 0 ? 'done' : item.arrivedAt > 0 ? 'open' : 'scheduled'

/** Слова закрытия; остальное в outcome - подпись нажатой кнопки или ответ как есть. */
const OUTCOME_WORDS = ['dismissed', 'withdrawn', 'cancelled', 'answered', 'tidied'] as const

export type InboxOutcomeWord = (typeof OUTCOME_WORDS)[number]

/**
 * Чем закрыто: слово закрытия, кнопка IDE без своей подписи (её вид) или текст - подпись нажатой
 * кнопки и ответ на вопрос. Одно правило для карточки и для чипа: слова даёт тот, кто показывает.
 */
export const outcomeOf = (
  item: InboxItem,
):
  | { kind: 'word'; key: InboxOutcomeWord }
  | { kind: 'action'; key: InboxActionKind }
  | { kind: 'text'; text: string } => {
  const word = OUTCOME_WORDS.find((one) => one === item.outcome)

  if (word) return { kind: 'word', key: word }

  const pressed = item.actions.find((one) => one.kind === item.outcome && !one.label)

  return pressed ? { kind: 'action', key: pressed.kind } : { kind: 'text', text: item.outcome }
}
