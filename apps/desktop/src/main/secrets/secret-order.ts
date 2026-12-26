import { byRank, rerank } from '../cloud/sync-rank'
import type { SecretEntry } from './secret-records'

/**
 * Порядок записей хранилища (ADR 0292): чистая часть, с тестом. Группа - записи одной папки или
 * записи раздела без папки. Пока её не трогали, она стоит по алфавиту; запись, которую поставили
 * рукой, получает место (поле `rank`).
 */

type Placed = Pick<SecretEntry, 'id' | 'title' | 'rank'>

const byTitle = (a: Placed, b: Placed): number =>
  a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) || (a.id < b.id ? -1 : 1)

/** Сначала расставленные рукой, по месту, за ними остальные по алфавиту - туда же встаёт новая. */
export const byPlace = (a: Placed, b: Placed): number => {
  if (a.rank && b.rank) return byRank(a, b)
  if (a.rank || b.rank) return a.rank ? -1 : 1

  return byTitle(a, b)
}

/**
 * Места после переноса: запись id встаёт перед beforeId, null - в конец группы. Место получают
 * только те, кто стоит не ниже неё: всё, что дальше, остаётся алфавитным хвостом. Поднять запись
 * наверх - одна правка, а не переписанная группа. Ответ - только сдвинутые.
 */
export const placesAfterMove = (
  group: readonly Placed[],
  id: string,
  beforeId: string | null,
): Map<string, string> => {
  const before = [...group].sort(byPlace)
  const moved = before.find((one) => one.id === id)

  if (!moved || beforeId === id) return new Map()

  const others = before.filter((one) => one.id !== id)
  const found = others.findIndex((one) => one.id === beforeId)
  const at = found < 0 ? others.length : found

  if (before[at]?.id === id) return new Map()

  const after = [...others.slice(0, at), moved, ...others.slice(at)]
  const lastRanked = after.findLastIndex((one) => one.rank !== '')

  return rerank(after.slice(0, Math.max(at, lastRanked) + 1))
}
