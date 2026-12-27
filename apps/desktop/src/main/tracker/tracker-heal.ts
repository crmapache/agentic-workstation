import type { TrackerBook } from './tracker-book'
import { openAgain } from './tracker-complete'
import { isConverted } from './tracker-heirs'
import type { TrackerRecord } from './tracker-records'
import { flagOf, isAlive, stampOf } from './tracker-records'
import { hasUnseenStep } from './tracker-subtasks'
import { TrackerTree } from './tracker-tree'

/**
 * Служебные отметки, которые ставит сама IDE, а не человек или ИИ: файл комментария доехал до
 * облака или убран (ADR 0236). Они не работа - иначе отправка файла, дошедшая после удаления
 * карточки на другом компьютере, вернула бы карточку.
 */
const SERVICE_FIELDS: ReadonlySet<string> = new Set(['uploadedTo', 'purged', 'erasedAt'])

const workStamps = (record: TrackerRecord): string[] =>
  Object.entries(record.fields)
    .filter(([name]) => !SERVICE_FIELDS.has(name))
    .map(([, field]) => field[1])

/**
 * Вернуть удалённых предков. Карточка возвращается со своим логом: комментарии, удалённые вместе с ней,
 * - тоже, иначе от неё остался бы один новый шаг.
 */
const revive = (book: TrackerBook, tree: TrackerTree, dead: readonly TrackerRecord[]) => {
  for (const ancestor of dead) {
    const log =
      ancestor.kind === 'card' ? tree.removedWith(ancestor.id, stampOf(ancestor, 'deleted')) : []

    for (const id of [ancestor.id, ...log]) book.write(id, { deleted: false }, true)
  }
}

/**
 * Сироты после встречных правок двух машин: одна удалила группу (задачу, поток), другая в это
 * время положила в неё карточку. Каскад первой этой карточки не знал, и живая запись осталась под
 * удалённым предком - невидимой нигде. Правило одно на всех машинах: правка новее удаления
 * возвращает предков (новая работа побеждает), старше - уходит вслед за ними. Подзадача (ADR 0296)
 * вслед не уходит, а остаётся под удалённой карточкой, как при её удалении: вернут карточку - вернётся и
 * она. Дети превращённой карточки - дело healHeirs.
 */
export const healOrphans = (book: TrackerBook): boolean => {
  const tree = new TrackerTree(book.records())
  let changed = false

  for (const record of book.records()) {
    if (record.kind === 'space' || !isAlive(record)) continue

    const line = tree.ancestors(record.id)
    const dead = line.filter((one) => flagOf(one, 'deleted') && one.kind !== 'space')
    const nearest = dead[0]

    if (!nearest || isConverted(nearest)) continue

    const touched = workStamps(record).reduce((last, stamp) => (stamp > last ? stamp : last), '')

    if (touched > stampOf(nearest, 'deleted')) revive(book, tree, dead)
    else if (record.kind === 'subtask') continue
    else book.write(record.id, { deleted: true }, true)

    changed = true
  }

  if (changed) book.commit()

  return changed
}

/**
 * Карточку закрыли на одном компьютере, а на другом в ней завели или снова открыли подзадачу (ADR
 * 0296): карточка снова открыта, иначе шаг пропал бы среди сделанного. Прежняя версия IDE закрывает её,
 * не зная о подзадачах вовсе, - с неотмеченной такая открывается тоже.
 */
export const healFinished = (book: TrackerBook): boolean => {
  const tree = new TrackerTree(book.records())
  const missed = tree
    .all('card')
    .filter((card) => isAlive(card) && flagOf(card, 'done') && hasUnseenStep(tree, card))

  for (const card of missed) openAgain(book, tree, card)
  if (missed.length > 0) book.commit()

  return missed.length > 0
}
