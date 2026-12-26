import type { TrackerCard, TrackerBoard } from '@shared/tracker'

import type { TrackerEditor } from '../tracker.types'
import { findNode } from '../tracker.utils'
import type { EntityTexts } from '../EntityModal/EntityModal.types'

/** Карточка доски по id. */
export const findCard = (board: TrackerBoard, cardId: string): TrackerCard | null => {
  const node = findNode(board.lists, cardId)

  return node?.kind === 'card' ? node.card : null
}

/** Тексты листа или колонки, которые правит окно; пока окно открыто, их могли удалить - null. */
export const entityTexts = (
  board: TrackerBoard,
  editor: Extract<TrackerEditor, { kind: 'list' | 'group' }>,
): EntityTexts | null => {
  const node = findNode(board.lists, editor.id)

  if (node?.kind === 'list')
    return { title: node.list.title, subtitle: node.list.description, done: null }
  if (node?.kind === 'group')
    return { title: node.group.title, subtitle: node.group.subtitle, done: node.group.done }

  return null
}
