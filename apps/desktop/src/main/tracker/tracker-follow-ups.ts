import { byRank, rankBetween } from '../cloud/sync-rank'
import type { TrackerBook } from './tracker-book'
import type { TrackerRecord } from './tracker-records'
import { refOf, textOf, isAlive } from './tracker-records'
import { blockerIdsOf } from './tracker-tiers'

/**
 * Продолжения задач (ADR 0120) больше не цепочка справа от задачи, а задачи, которые её ждут
 * (ADR 0230). Записи прежних версий IDE держали продолжение за задачу полем parent; здесь они
 * становятся обычными задачами её группы - сразу под ней, по порядку цепочки, и каждая ждёт
 * предыдущую. Правило одно на всех машинах и идёт после любой перемены: продолжение, которое
 * заведёт прежняя версия на другом компьютере, тоже станет задачей.
 */

/** Насколько глубоко идёт цепочка parent: гонки правок не дадут зациклить. */
const MAX_DEPTH = 8

/**
 * Задача цепочки по полю parent: цикл (две машины перенесли задачи друг к другу) рвётся на
 * карточке с меньшим id, как рвала прежняя версия; null - цепочка оборвана или слишком длинна.
 */
const rootOf = (byId: Map<string, TrackerRecord>, record: TrackerRecord): TrackerRecord | null => {
  const seen: TrackerRecord[] = []
  let current: TrackerRecord | undefined = record

  for (let depth = 0; current && depth < MAX_DEPTH; depth += 1) {
    if (seen.includes(current)) {
      const cycle = seen.slice(seen.indexOf(current))

      return cycle.reduce((least, one) => (one.id < least.id ? one : least))
    }

    seen.push(current)

    const parent = refOf(current, 'parent')

    if (!parent) return current

    current = byId.get(parent)
  }

  return null
}

const rankedOf = (record: TrackerRecord) => ({
  id: record.id,
  rank: textOf(record, 'rank'),
  record,
})

/** Перевести продолжения в задачи. Возвращает, поменялось ли что-то. */
export const healFollowUps = (book: TrackerBook): boolean => {
  const records = book.records()
  const linked = records.filter(
    (record) => record.kind === 'card' && isAlive(record) && refOf(record, 'parent'),
  )

  if (linked.length === 0) return false

  const byId = new Map(records.map((record) => [record.id, record]))
  const chains = new Map<string, TrackerRecord[]>()

  for (const record of linked) {
    const root = rootOf(byId, record)

    // Корень цикла или оборванная цепочка - просто задача своей группы.
    if (!root || root.id === record.id) book.write(record.id, { parent: '' }, true)
    else chains.set(root.id, [...(chains.get(root.id) ?? []), record])
  }

  for (const [rootId, chain] of chains) {
    const root = byId.get(rootId)
    const group = root ? refOf(root, 'group') : null

    if (!root || !group) continue

    // Следующая задача группы после корня; продолжения, ещё не переведённые, - не задачи.
    const next = records
      .filter(
        (one) =>
          one.kind === 'card' &&
          isAlive(one) &&
          refOf(one, 'group') === group &&
          !refOf(one, 'parent'),
      )
      .map(rankedOf)
      .sort(byRank)
      .find((one) => byRank(one, rankedOf(root)) > 0)
    let after = textOf(root, 'rank')
    let previous = root.id

    for (const { record } of chain.map(rankedOf).sort(byRank)) {
      const rank = rankBetween(after, next?.rank ?? null)
      const blockedBy = [...new Set([...blockerIdsOf(record), previous])]

      book.write(record.id, { parent: '', group, rank, blockedBy }, true)
      after = rank
      previous = record.id
    }
  }

  book.commit()

  return true
}
