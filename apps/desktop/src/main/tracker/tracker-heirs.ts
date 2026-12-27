import { isRecord } from '@shared/records'
import { SUBTASK_LIMITS } from '@shared/tracker-subtasks'

import { stampTime } from '../cloud/edit-clock'
import type { RecordField } from '../cloud/sync-records'
import type { TrackerBook } from './tracker-book'
import { dueValue } from './tracker-fields'
import { followDone } from './tracker-groups'
import { obstacleField } from './tracker-obstacles'
import type { TrackerRecord } from './tracker-records'
import { refOf, flagOf, stampOf, valueOf } from './tracker-records'
import { roundOf, subtaskOf, tickFields } from './tracker-subtasks'
import { TrackerTree } from './tracker-tree'
import { repeatValue } from './tracker-view'

/**
 * Превратили на одном компьютере, а правили на другом (ADR 0296). Карточка, ставшая подзадачей, и
 * подзадача, ставшая карточкой, удалены, но помнят, чем стали (поле became - id новой записи). По нему
 * написанное и отмеченное в прежней, пока о превращении там не знали, находит новую, а не пропадает
 * вслед за удалённой.
 */

/** Чем стала удалённая запись; null - ничем или её потом удалили заново. */
const heirIdOf = (record: TrackerRecord): string | null =>
  flagOf(record, 'deleted') && stampOf(record, 'became') > stampOf(record, 'deleted')
    ? refOf(record, 'became')
    : null

/** Превращена ли запись: её детей ведёт healHeirs, вслед за ней они не уходят. */
export const isConverted = (record: TrackerRecord): boolean => heirIdOf(record) !== null

/**
 * Карточка, где теперь лежит написанное в превращённой: та, в которую она вошла, а вошла и та - дальше
 * по цепочке. null - запись новой подзадачи ещё в пути. Два компьютера встречно превратили друг в друга
 * одну пару - остаётся карточка с меньшим id: правило одно на всех машинах.
 */
const homeOf = (tree: TrackerTree, card: TrackerRecord): TrackerRecord | null => {
  const path: TrackerRecord[] = []
  let current = card

  for (;;) {
    const heirId = heirIdOf(current)
    const at = path.indexOf(current)

    if (!heirId) return current
    if (at >= 0) return path.slice(at).reduce((a, b) => (b.id < a.id ? b : a))

    path.push(current)

    const heir = tree.get(heirId)
    const next = heir && tree.get(refOf(heir, 'card') ?? '')

    if (!next) return null

    current = next
  }
}

/**
 * Перенести написанное в карточке from в карточку to: комментарии с файлами и подзадачи. Подзадача без
 * своего дня брала срок своей карточки - дальше он её; галочка пересказана в круге новой.
 */
export const moveInside = (
  book: TrackerBook,
  tree: TrackerTree,
  from: TrackerRecord,
  to: TrackerRecord,
): boolean => {
  let changed = false

  for (const { id } of tree.children(from.id, 'comment'))
    changed = book.write(id, { card: to.id }, true) || changed

  for (const { id, record } of tree.children(from.id, 'subtask')) {
    const { due, done } = subtaskOf(record, from)
    const fields = { card: to.id, due: due ?? dueValue(from), ...tickFields(record, to, done) }

    changed = book.write(id, fields, true) || changed
  }

  return changed
}

/** Дети превращённой карточки, о которых не знал превративший, - за ней. */
const moveKids = (book: TrackerBook, tree: TrackerTree, card: TrackerRecord): boolean => {
  const home = homeOf(tree, card)

  if (!home) return false

  // Встречное превращение: карточка остаётся карточкой, а подзадача, которой она стала, не нужна.
  const twin = heirIdOf(home)

  if (twin) {
    book.write(twin, { deleted: true }, true)
    book.write(home.id, { deleted: false }, true)
  }

  return home.id === card.id ? twin !== null : moveInside(book, tree, card, home) || twin !== null
}

const clipped = ([value, stamp]: RecordField): RecordField => {
  const text = typeof value === 'string' ? value : ''

  return [
    text.length > SUBTASK_LIMITS.text ? `${text.slice(0, SUBTASK_LIMITS.text - 1)}…` : text,
    stamp,
  ]
}

/** Поля карточки под «ждём», которое поправили в подзадаче уже после: сняли - случилось. */
const waitsField = (record: TrackerRecord, heir: TrackerRecord, [value, stamp]: RecordField) => {
  const name = obstacleField(record.id)
  const current = valueOf(heir, name)
  const next = value
    ? { text: value, done: false, at: stampTime(stamp) }
    : isRecord(current)
      ? { ...current, done: true }
      : null

  return next && { [name]: [next, stamp] satisfies RecordField }
}

/**
 * Правки прежней записи, сделанные позже её превращения, - в новую, с их же отметками: текст, день,
 * галочка и «ждём». Повторяющуюся галочка прежней подзадачи не закрывает: у неё свой круг.
 */
const carryEdits = (book: TrackerBook, tree: TrackerTree, record: TrackerRecord): boolean => {
  const heir = tree.get(heirIdOf(record) ?? '')

  if (!heir) return false

  const isCard = heir.kind === 'card'
  const late = (name: string): RecordField | undefined =>
    stampOf(record, name) > stampOf(record, 'deleted') ? record.fields[name] : undefined
  const title = late(isCard ? 'text' : 'title')
  const due = late('due')
  const waits = isCard ? late('waits') : undefined
  const done = isCard && repeatValue(heir) ? undefined : late('done')
  const round = isCard ? 0 : roundOf(tree.get(refOf(heir, 'card') ?? ''))
  const wasDone = flagOf(heir, 'done')
  const changed = book.carry(heir.id, {
    ...(title && (isCard ? { title } : { text: clipped(title) })),
    ...(due && { due }),
    ...(done && { done, ...(round > 0 && { round: [round, done[1]] }) }),
    ...(waits && waitsField(record, heir, waits)),
  })

  if (isCard && done && flagOf(heir, 'done') !== wasDone) {
    book.carry(heir.id, { doneAt: [wasDone ? null : stampTime(done[1]), done[1]] })
    followDone(book, tree, heir)
  }

  return changed
}

/** Превращённые записи после встречных правок: дети и поздние правки - в то, чем они стали. */
export const healHeirs = (book: TrackerBook): boolean => {
  const gone = book.records().filter(isConverted)

  if (gone.length === 0) return false

  const tree = new TrackerTree(book.records())
  let changed = false

  for (const record of gone) {
    changed = carryEdits(book, tree, record) || changed
    if (record.kind === 'card') changed = moveKids(book, tree, record) || changed
  }

  if (changed) book.commit()

  return changed
}
