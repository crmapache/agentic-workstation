import type { DraftChip } from '@shared/message-draft'
import type { TrackerOp, TrackerProject } from '@shared/tracker'
import { cardChip, groupChip } from '@shared/tracker-link'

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

  if (place.kind === 'flow') return near.nextFlow.get(source.id) === place.beforeId
  if (place.kind === 'group')
    return (
      near.flowOf.get(source.id) === place.flowId &&
      near.nextGroup.get(source.id) === place.beforeId
    )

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

/** Место на шаг выше или ниже (у группы и потока - левее или правее) - для клавиш и меню. */
export const stepPlace = (
  project: TrackerProject,
  source: DragSource,
  delta: -1 | 1,
): DropPlace | null => {
  if (source.kind === 'flow') {
    const beforeId = stepIn(
      project.flows.map((flow) => flow.id),
      source.id,
      delta,
    )

    return beforeId === undefined ? null : { kind: 'flow', beforeId }
  }

  for (const flow of project.flows) {
    const groupIds = flow.groups.map((group) => group.id)

    if (source.kind === 'group' && groupIds.includes(source.id)) {
      const beforeId = stepIn(groupIds, source.id, delta)

      return beforeId === undefined ? null : { kind: 'group', flowId: flow.id, beforeId }
    }

    for (const group of flow.groups) {
      const taskIds = group.tasks.map((task) => task.id)

      if (taskIds.includes(source.id)) {
        const beforeId = stepIn(taskIds, source.id, delta)

        return beforeId === undefined ? null : { kind: 'card', groupId: group.id, beforeId }
      }
    }
  }

  return null
}

/** Правка доски для броска. */
export const opOf = (projectId: string, source: DragSource, place: DropPlace): TrackerOp =>
  place.kind === 'flow'
    ? { kind: 'flow.move', id: source.id, projectId, beforeId: place.beforeId }
    : place.kind === 'group'
      ? { kind: 'group.move', id: source.id, flowId: place.flowId, beforeId: place.beforeId }
      : { kind: 'card.move', id: source.id, groupId: place.groupId, beforeId: place.beforeId }

/** Подпись призрака: заголовок того, что несут. */
export const titleOf = (project: TrackerProject, source: DragSource): string => {
  const node = findNode([project], source.id)

  switch (node?.kind) {
    case 'flow':
      return node.flow.title
    case 'group':
      return node.group.title
    case 'card':
      return node.card.title
    default:
      return ''
  }
}

/**
 * Что ляжет в поле чата, если бросить туда несомое (ADR 0127, 0230): карточка - её чипом, тем же,
 * что «Copy link»; группа целиком - чипом группы, ссылкой на все её задачи; поток - ничего.
 */
export const chatChipOf = (project: TrackerProject, id: string): DraftChip | null => {
  const node = findNode([project], id)

  if (node?.kind === 'card') return cardChip(node.card)
  if (node?.kind === 'group') return groupChip(node.group)

  return null
}
