import { z } from 'zod'

import { ID, TEXT, PROJECT_KEY } from './command-fields'

/** Потолки полей карточки - те же, что у доски IDE (TRACKER_LIMITS). */
export const CARD_TITLE_MAX = 300
export const CARD_TEXT_MAX = 20_000
/** Подзадача - короткая строка (SUBTASK_LIMITS у IDE). */
export const SUBTASK_TEXT_MAX = 200

/** Срок без пояса: дата и, если есть, время - как их понимает доска IDE. */
const DUE = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    time: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .nullable(),
  })
  .nullable()

/** Поля карточки, которые правит телефон; не названо - остаётся как было. */
const CARD_FIELDS = {
  title: z.string().trim().min(1).max(CARD_TITLE_MAX),
  subtitle: z.string().max(CARD_TITLE_MAX).optional(),
  description: z.string().max(CARD_TEXT_MAX).optional(),
  due: DUE.optional(),
  priority: z.int().min(1).max(4).optional(),
  doing: z.boolean().optional(),
  done: z.boolean().optional(),
}

/**
 * Правка доски одним действием - часть TrackerOp окна (ADR 0259): завести и поправить карточку,
 * переставить её, дописать комментарий, отметить и дописать подзадачу (ADR 0296; день, «ждём» и
 * порядок - за столом). finish - закрыть карточку вместе с оставшимися подзадачами. Проекты, потоки, колонки, повтор, зависимости, сценарий
 * карточки и удаление - за столом.
 */
const TRACKER_OP = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('card.create'), groupId: ID, fields: z.object(CARD_FIELDS) }),
  z.object({
    kind: z.literal('card.update'),
    cardId: ID,
    fields: z.object({ ...CARD_FIELDS, title: CARD_FIELDS.title.optional() }),
    finish: z.boolean().optional(),
  }),
  /** beforeId - встать перед этой карточкой, null - в конец колонки. */
  z.object({
    kind: z.literal('card.move'),
    cardId: ID,
    groupId: ID,
    beforeId: ID.nullable(),
    finish: z.boolean().optional(),
  }),
  z.object({ kind: z.literal('subtask.mark'), subtaskId: ID, done: z.boolean() }),
  z.object({
    kind: z.literal('subtask.add'),
    cardId: ID,
    text: z.string().trim().min(1).max(SUBTASK_TEXT_MAX),
  }),
  z.object({ kind: z.literal('comment.add'), cardId: ID, text: TEXT.min(1) }),
])

export type TrackerEdit = z.output<typeof TRACKER_OP>

/** Куда отправить: новая очередь (в своей worktree или в папке проекта) или открытая. */
const SEND_TARGET = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('new'), worktree: z.boolean() }),
  z.object({ kind: z.literal('queue'), queueId: ID }),
])

/** Что отправить: одну карточку или всю колонку сверху вниз. */
const SEND_SOURCE = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('card'), cardId: ID }),
  z.object({ kind: z.literal('group'), groupId: ID }),
])

/** Источник календаря из формы телефона - поля формы окна; разбирает и проверяет их IDE. */
const SOURCE_BASE = {
  /** null - новый источник. */
  id: ID.nullable(),
  name: z.string().trim().min(1).max(80),
  color: z.int().min(0).max(5),
  visible: z.boolean(),
  inOverlaps: z.boolean(),
}

const WEEKS = z.int().min(1).max(8)
const INSTRUCTIONS = z.string().max(2_000)
const CONNECTOR = z.string().min(1).max(160)

const CALENDAR_SOURCE = z.discriminatedUnion('kind', [
  z.object({
    ...SOURCE_BASE,
    kind: z.literal('google'),
    connectorId: CONNECTOR,
    calendarIds: z.array(z.string().min(1).max(2_000)).max(50),
  }),
  /** url - ссылка целиком; пусто при правке - прежняя: телефон её не знает. */
  z.object({ ...SOURCE_BASE, kind: z.literal('ics'), url: z.string().max(2_000) }),
  z.object({
    ...SOURCE_BASE,
    kind: z.literal('ai-browser'),
    connectorId: CONNECTOR,
    profile: z.string().min(1).max(160),
    url: z.string().min(1).max(2_000),
    instructions: INSTRUCTIONS,
    allowClicks: z.boolean(),
    signIn: ID.nullable(),
    weeksAhead: WEEKS,
  }),
  z.object({
    ...SOURCE_BASE,
    kind: z.literal('ai-screen'),
    connectorId: CONNECTOR,
    app: z.string().trim().min(1).max(80),
    instructions: INSTRUCTIONS,
    weeksAhead: WEEKS,
  }),
])

export type CalendarSourceEdit = z.output<typeof CALENDAR_SOURCE>

/**
 * Правка трекера и календаря с телефона (ADR 0259, дополняет чтение ADR 0232).
 *
 * - tracker.apply - правка доски одним действием; ответ - id новой карточки и новый срок
 *   повторяющейся, которую отметили сделанной.
 * - tracker.send - карточку или колонку в очередь сценариев.
 * - calendar.markOverlap - накладку видел человек (или снять отметку).
 * - calendar.sources - источники с полями формы и из чего выбирать (аккаунты Google, профили Chrome,
 *   записи входа именами); saveSource, patchSource, removeSource, syncSource - как в окне. Чем ИИ
 *   читает источник и запасной путь по экрану телефон не меняет: IDE оставляет прежние.
 */
export const PLANNING_EDIT_ARGS = {
  'tracker.apply': z.object({ projectKey: PROJECT_KEY, op: TRACKER_OP }),
  'tracker.send': z.object({ projectKey: PROJECT_KEY, source: SEND_SOURCE, target: SEND_TARGET }),
  'calendar.markOverlap': z.object({ key: z.string().min(1).max(1_000), seen: z.boolean() }),
  'calendar.sources': z.object({}),
  'calendar.saveSource': z.object({ source: CALENDAR_SOURCE }),
  'calendar.patchSource': z.object({
    sourceId: ID,
    visible: z.boolean().optional(),
    inOverlaps: z.boolean().optional(),
  }),
  'calendar.removeSource': z.object({ sourceId: ID }),
  'calendar.syncSource': z.object({ sourceId: ID }),
} as const

export const PLANNING_EDIT_LIMITS: Readonly<Record<keyof typeof PLANNING_EDIT_ARGS, number>> = {
  'tracker.apply': 40,
  'tracker.send': 10,
  'calendar.markOverlap': 30,
  'calendar.sources': 30,
  'calendar.saveSource': 10,
  'calendar.patchSource': 30,
  'calendar.removeSource': 5,
  'calendar.syncSource': 6,
}
