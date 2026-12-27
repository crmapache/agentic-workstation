import type { DraftChip } from '@shared/message-draft'
import type { TrackerOp, TrackerList } from '@shared/tracker'
import { cardChip, groupChip } from '@shared/tracker-link'
import { tierOf } from '@shared/tracker-waits'

import type { BoardNeighbours } from '../tracker.utils'
import { findNode } from '../tracker.utils'
import type { DropPlace, DragSource } from './Board.types'

/** Место, где несомое и так стоит: бросок туда ничего не меняет. */
export const isSamePlace = (
  source: DragSource,
  place: DropPlace,
  near: BoardNeighbours,
): boolean => {
  if (place.beforeId === source.id) return true

  if (place.kind === 'group') return near.nextGroup.get(source.id) === place.beforeId

  return (
    near.groupOf.get(source.id) === place.groupId && near.nextTask.get(source.id) === place.beforeId
  )
}

/** Список, где стоит несомое, и место «на шаг» в нём; null - дальше некуда. */
const stepIn = (ids: readonly string[], id: string, delta: -1 | 1) => {
  const index = ids.indexOf(id)
  const target = index + delta

  if (index < 0 || target < 0 || target >= ids.length) return undefined

  return delta < 0 ? (ids[target] ?? null) : (ids[target + 1] ?? null)
}

/**
 * Место на шаг выше или ниже (у колонки - левее или правее) - для клавиш и меню. Карточка двигается в
 * своём ярусе (ADR 0300): доступная среди доступных, заблокированная среди заблокированных, а
 * сделанные стоят по времени (ADR 0295).
 */
export const stepPlace = (
  list: TrackerList,
  source: DragSource,
  delta: -1 | 1,
): DropPlace | null => {
  if (source.kind === 'group') {
    const beforeId = stepIn(
      list.groups.map((group) => group.id),
      source.id,
      delta,
    )

    return beforeId === undefined ? null : { kind: 'group', listId: list.id, beforeId }
  }

  for (const group of list.groups) {
    const card = group.tasks.find((task) => task.id === source.id)

    if (card) {
      const movable = group.done
        ? group.tasks
        : group.tasks.filter((task) => !task.done && tierOf(task) === tierOf(card))
      const beforeId = stepIn(
        movable.map((task) => task.id),
        source.id,
        delta,
      )

      return beforeId === undefined ? null : { kind: 'card', groupId: group.id, beforeId }
    }
  }

  return null
}

/** Правка доски для броска. */
export const opOf = (source: DragSource, place: DropPlace): TrackerOp =>
  place.kind === 'group'
    ? { kind: 'group.move', id: source.id, listId: place.listId, beforeId: place.beforeId }
    : { kind: 'card.move', id: source.id, groupId: place.groupId, beforeId: place.beforeId }

/** Подпись призрака: заголовок того, что несут. */
export const titleOf = (list: TrackerList, source: DragSource): string => {
  const node = findNode([list], source.id)

  return node?.kind === 'group' ? node.group.title : node?.kind === 'card' ? node.card.title : ''
}

/**
 * Что ляжет в поле чата, если бросить туда несомое (ADR 0127, 0230): карточка - её чипом, тем же,
 * что «Copy link»; колонка или день - чипом группы, ссылкой на все её задачи.
 */
export const chatChipOf = (list: TrackerList, id: string): DraftChip | null => {
  const node = findNode([list], id)

  if (node?.kind === 'card') return cardChip(node.card)
  if (node?.kind === 'group') return groupChip(node.group)

  return null
}
