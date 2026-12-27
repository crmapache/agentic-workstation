import type { TrackerCardFields } from '@shared/tracker'
import { isLockedWith, TRACKER_LOCK_OPEN } from '@shared/tracker'
import type { TrackerAuthor } from '@shared/tracker-comments'
import { TIER } from '@shared/tracker-waits'

import { rankBefore, rankBetween } from '../cloud/sync-rank'
import type { TrackerBook } from './tracker-book'
import type { StagedFiles } from './tracker-comment-ops'
import { TrackerError } from './tracker-fields'
import type { GroupPlace } from './tracker-groups'
import { groupOn, templateOf } from './tracker-groups'
import type { RecordKind, TrackerRecord } from './tracker-records'
import { numberOf } from './tracker-records'
import { tierIn, isHeldIn } from './tracker-tiers'
import type { Ranked, TrackerTree } from './tracker-tree'
import type { CardLocal } from './tracker-view'
import { cardOf } from './tracker-view'

/**
 * Проверки правки доски: запись живая, своя (того же пространства) и не в архиве. Идут до первой
 * записи в книгу: отказ не оставляет полуправки.
 */

/**
 * Где идёт правка: книга, пространство доски, папка проекта IDE, из которой правят (запуск в
 * срок помнит её), время правки и то, что о карточках знает только этот компьютер (очереди). Кто
 * правит и где лежат положенные файлы - для комментариев (ADR 0236); без папки файлов
 * комментарий с файлами не создаётся.
 */
export type OpContext = {
  book: TrackerBook
  spaceId: string
  projectPath: string
  now: number
  local: CardLocal
  author: TrackerAuthor
  files: StagedFiles | null
}

/** Живая запись своей доски или отказ: чужая доска - wrongBoard, нет такой - notFound. */
export const own = (
  ctx: OpContext,
  tree: TrackerTree,
  id: string,
  kind: RecordKind,
): TrackerRecord => {
  const record = tree.alive(id, kind)

  if (!record) throw new TrackerError('notFound')
  if (tree.spaceOf(id) !== ctx.spaceId) throw new TrackerError('wrongBoard')

  return record
}

/** Лист, куда можно класть: в архиве - отказ. */
export const openList = (ctx: OpContext, tree: TrackerTree, id: string) => {
  const list = own(ctx, tree, id, 'project')

  if (numberOf(list, 'archivedAt') !== null) throw new TrackerError('archived')

  return list
}

/** Лист канбана: у недельного колонок нет, его дни выводятся из сроков (ADR 0289). */
export const openBoard = (ctx: OpContext, tree: TrackerTree, id: string) => {
  const list = openList(ctx, tree, id)

  if (templateOf(list) !== 'board') throw new TrackerError('notBoard')

  return list
}

/** Запись на листе не из архива: колонку и карточку архивного листа не правят. */
export const openBranch = (ctx: OpContext, tree: TrackerTree, id: string, kind: RecordKind) => {
  const record = own(ctx, tree, id, kind)
  const list = tree.ancestor(id, 'project')

  if (list && numberOf(list, 'archivedAt') !== null) throw new TrackerError('archived')

  return record
}

/** Группа, куда кладут карточку: колонка канбана, день недельного листа или сам этот лист. */
export const openGroup = (ctx: OpContext, tree: TrackerTree, id: string): GroupPlace => {
  const place = groupOn(tree, id)

  if (!place) throw new TrackerError('notFound')

  openBranch(ctx, tree, place.holder.id, place.holder.kind)

  return place
}

/**
 * Карточка со сценарием в работе (ADR 0110) принимает только текст и отметки (ADR 0215);
 * выполненную сценарием открывает снятая отметка той же правкой. Поле с прежним значением - не
 * правка: модель могла прислать его заново вместе с описанием.
 */
export const assertOpenFields = (
  ctx: OpContext,
  tree: TrackerTree,
  record: TrackerRecord,
  fields: Partial<TrackerCardFields>,
) => {
  const card = cardOf(record, ctx.local, tree)

  if (!isLockedWith(card.lock, fields.done ?? card.done)) return

  const closed = (Object.keys(fields) as (keyof TrackerCardFields)[]).some(
    (key) =>
      !TRACKER_LOCK_OPEN.includes(key) && JSON.stringify(fields[key]) !== JSON.stringify(card[key]),
  )

  if (closed) throw new TrackerError('locked')
}

/**
 * Кого карточка может ждать (ADR 0230): живые карточки своей доски, не она сама и не те, что сами
 * ждут её (прямо или через других), - иначе обе ждали бы друг друга вечно. cardId null - новая
 * карточка: её ещё никто не ждёт.
 */
export const assertBlockers = (
  ctx: OpContext,
  tree: TrackerTree,
  cardId: string | null,
  ids: readonly string[],
) => {
  for (const id of ids) {
    if (id === cardId || !tree.alive(id, 'card') || tree.spaceOf(id) !== ctx.spaceId)
      throw new TrackerError('badBlocker')
    if (cardId !== null && tree.reaches(id, cardId)) throw new TrackerError('badBlocker')
  }
}

/** Живые листы доски не из архива, по месту. */
export const openLists = (tree: TrackerTree, spaceId: string) =>
  tree.children(spaceId, 'project').filter((one) => numberOf(one.record, 'archivedAt') === null)

/**
 * Место перед beforeId в списке (null - в конец). Соседи с одним местом (вставки с двух машин в
 * одну мс, первые карточки разных колонок, сошедшиеся в одном дне) между собой места не оставляют:
 * сначала все, кто стоит с ними после линии броска, сдвигаются чуть дальше по порядку, и новое
 * встаёт ровно туда, где была линия.
 */
export const slotBefore = (
  ctx: OpContext,
  list: readonly Ranked[],
  beforeId: string | null,
): string => {
  const index = beforeId === null ? -1 : list.findIndex((item) => item.id === beforeId)
  const previous = index > 0 ? list[index - 1] : undefined

  if (!previous || previous.rank !== list[index]?.rank) return rankBefore(list, beforeId)

  const equal = list.slice(index).filter((item) => item.rank === previous.rank)
  const after = list[index + equal.length]?.rank ?? null
  const slot = rankBetween(previous.rank, after)
  let last = slot

  for (const item of equal) {
    last = rankBetween(last, after)
    ctx.book.write(item.id, { rank: last }, true)
  }

  return slot
}

/**
 * Место карточки в группе перед beforeId (null - в конец), сама она не в счёт. Группа стоит ярусами при
 * любых местах (boardOrder, ADR 0295, 0300): доступная среди заблокированных или сделанных - это конец
 * доступных, а не место, где та стояла раньше; заблокированная среди доступных - первая из
 * заблокированных. В колонке сделанного порядок свой, по месту. card null - новая карточка.
 */
export const cardSlot = (
  ctx: OpContext,
  tree: TrackerTree,
  groupId: string,
  beforeId: string | null,
  card: TrackerRecord | null,
  isHeld: boolean = card !== null && isHeldIn(tree, card),
): string => {
  const slots = tree.slots(groupId).filter((one) => one.id !== card?.id)
  const before = slots.find((one) => one.id === beforeId)

  if (!before || tree.isDoneColumn(groupId)) return slotBefore(ctx, slots, beforeId)

  const own = isHeld ? TIER.held : TIER.free
  const tier = tierIn(tree, before.record)

  if (tier > own) return slotBefore(ctx, slots, null)
  if (tier === own) return slotBefore(ctx, slots, beforeId)

  return slotBefore(
    ctx,
    slots,
    slots.find((one) => tierIn(tree, one.record) === own)?.id ?? beforeId,
  )
}
