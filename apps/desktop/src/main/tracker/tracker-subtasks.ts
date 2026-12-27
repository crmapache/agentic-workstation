import { isRecord } from '@shared/records'
import type { TrackerDue } from '@shared/tracker'
import type {
  TrackerSubtask,
  TrackerSubtaskDraft,
  TrackerSubtaskFields,
} from '@shared/tracker-subtasks'
import { cardDay, openSubtasks, SUBTASK_LIMITS } from '@shared/tracker-subtasks'

import { dueOf, TrackerError } from './tracker-fields'
import type { TrackerRecord } from './tracker-records'
import { flagOf, textOf, stampOf, valueOf, numberOf } from './tracker-records'
import type { TrackerTree } from './tracker-tree'

/**
 * Подзадачи карточки в записях (ADR 0296): каждая - своя запись вида subtask под карточкой, поля -
 * text, done, due, waits и место rank. Слияние по полю: отметка на одном компьютере не спорит с
 * новым днём той же подзадачи на другом, а удаление карточки и «Undo» уносят и возвращают их, как
 * комментарии.
 *
 * Служебные поля: round - круг повторяющейся, к которому относится галочка, closed у карточки - с какими
 * подзадачами её закрыли. Без них встречные правки двух компьютеров врали бы: галочка прошлого круга
 * стояла бы в новом, а шаг, которого закрывший не видел, пропал бы среди сделанного.
 */

/** Срок записи; не прошёл бы проверку правки - читается как пустой. */
const dayOf = (record: TrackerRecord): TrackerDue | null => {
  try {
    return dueOf(valueOf(record, 'due') ?? null)
  } catch {
    return null
  }
}

/** Сколько кругов повторяющейся карточки уже закрыто. */
export const roundOf = (card: TrackerRecord | undefined): number =>
  (card && numberOf(card, 'round')) ?? 0

/** Подзадача карточки card: галочка прошлого круга в новом не стоит. */
export const subtaskOf = (
  record: TrackerRecord,
  card: TrackerRecord | undefined,
): TrackerSubtask => ({
  id: record.id,
  text: textOf(record, 'text'),
  done: flagOf(record, 'done') && (numberOf(record, 'round') ?? 0) === roundOf(card),
  due: dayOf(record),
  waits: textOf(record, 'waits'),
})

/** Поля галочки: стоящая помнит круг карточки. record null - подзадача новая. */
export const tickFields = (
  record: TrackerRecord | null,
  card: TrackerRecord | undefined,
  done: boolean,
): { done: boolean; round?: number } => {
  const round = roundOf(card)

  return {
    done,
    ...(done && ((record && numberOf(record, 'round')) ?? 0) !== round && { round }),
  }
}

/** Отметка часов галочки: поставили, сняли или перенесли в новый круг. */
const tickedAt = (record: TrackerRecord): string => {
  const [done, round] = [stampOf(record, 'done'), stampOf(record, 'round')]

  return done > round ? done : round
}

/**
 * С чем карточку закрывают: id подзадач и отметки их галочек (поле closed). undefined - подзадач у неё
 * нет.
 */
export const closedWith = (
  tree: TrackerTree,
  cardId: string,
): Record<string, string> | undefined => {
  const steps = tree.children(cardId, 'subtask')

  return steps.length > 0
    ? Object.fromEntries(steps.map(({ id, record }) => [id, tickedAt(record)]))
    : undefined
}

/**
 * Есть ли у закрытой карточки шаг, о котором закрывший не знал: дописали или сняли галочку на другом
 * компьютере - хоть до закрытия, хоть после. Неотмеченная с отметкой старше той, с какой её закрыли, -
 * не он: записи едут пачками, и её галочка ещё в пути.
 */
export const hasUnseenStep = (tree: TrackerTree, card: TrackerRecord): boolean => {
  const closed = valueOf(card, 'closed')
  const seen: Record<string, unknown> = isRecord(closed) ? closed : {}

  return tree.children(card.id, 'subtask').some(({ id, record }) => {
    const at = seen[id]

    return !subtaskOf(record, card).done && !(typeof at === 'string' && tickedAt(record) < at)
  })
}

/** Подзадачи карточки по порядку. */
export const subtasksOf = (tree: TrackerTree, cardId: string): TrackerSubtask[] =>
  tree.children(cardId, 'subtask').map(({ record }) => subtaskOf(record, tree.get(cardId)))

/** Есть ли у карточки неотмеченные: с ними она не закрывается. */
export const hasOpenSubtasks = (tree: TrackerTree, cardId: string): boolean =>
  openSubtasks(subtasksOf(tree, cardId)).length > 0

/** День карточки по записям (cardDay): срок и дни подзадач. */
export const cardDayOf = (tree: TrackerTree, record: TrackerRecord): TrackerDue | null =>
  cardDay({
    done: flagOf(record, 'done'),
    due: dayOf(record),
    subtasks: subtasksOf(tree, record.id),
  })

/** Одна строка без переносов; длиннее потолка - отказ, а не обрезка. */
const lineOf = (value: unknown, limit: number): string => {
  if (typeof value !== 'string') throw new TrackerError('badSubtask')

  const line = value.replace(/\s+/g, ' ').trim()

  if (line.length > limit) throw new TrackerError('tooLong')

  return line
}

/** Присланные поля подзадачи, каждое проверено: окну и модели не верим. */
export const subtaskFieldsOf = (
  fields: Partial<Record<keyof TrackerSubtaskFields, unknown>>,
): Partial<TrackerSubtaskFields> => {
  const out: Partial<TrackerSubtaskFields> = {}

  if (fields.text !== undefined) {
    out.text = lineOf(fields.text, SUBTASK_LIMITS.text)
    if (!out.text) throw new TrackerError('badSubtask')
  }
  if (fields.waits !== undefined) out.waits = lineOf(fields.waits ?? '', SUBTASK_LIMITS.waits)
  if (fields.due !== undefined) out.due = dueOf(fields.due)
  if (fields.done !== undefined) out.done = fields.done === true

  return out
}

/** Новые подзадачи пачкой: битая одна - не встаёт ни одной. taken - сколько у карточки уже есть. */
export const subtaskDraftsOf = (value: unknown, taken = 0): TrackerSubtaskFields[] => {
  if (!Array.isArray(value)) throw new TrackerError('badSubtask')
  if (value.length + taken > SUBTASK_LIMITS.count) throw new TrackerError('badSubtask')

  return (value as unknown[]).map((one) => {
    const draft: Partial<TrackerSubtaskDraft> = isRecord(one) ? one : {}
    const fields = subtaskFieldsOf({ ...draft, text: draft.text ?? '' })

    return { done: false, due: null, waits: '', ...fields, text: fields.text ?? '' }
  })
}
