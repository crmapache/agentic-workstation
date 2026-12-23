import type { TrackerBook } from './tracker-book'
import type { TrackerRecord } from './tracker-records'
import { flagOf, isAlive } from './tracker-records'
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
 * Сироты после встречных правок двух машин: одна удалила группу (задачу, поток), другая в это
 * время положила в неё карточку. Каскад первой этой карточки не знал, и живая запись осталась под
 * удалённым предком - невидимой нигде. Правило одно на всех машинах: правка новее удаления
 * возвращает предков (новая работа побеждает), старше - уходит вслед за ними.
 */
export const healOrphans = (book: TrackerBook): boolean => {
  const tree = new TrackerTree(book.records())
  let changed = false

  for (const record of book.records()) {
    if (record.kind === 'space' || !isAlive(record)) continue

    const line = tree.ancestors(record.id)
    const dead = line.filter((one) => flagOf(one, 'deleted') && one.kind !== 'space')
    const nearest = dead[0]

    if (!nearest) continue

    const touched = workStamps(record).reduce((last, stamp) => (stamp > last ? stamp : last), '')
    const removed = nearest.fields.deleted?.[1] ?? ''

    if (touched > removed) {
      for (const ancestor of dead) book.write(ancestor.id, { deleted: false }, true)
    } else {
      book.write(record.id, { deleted: true }, true)
    }

    changed = true
  }

  if (changed) book.commit()

  return changed
}
