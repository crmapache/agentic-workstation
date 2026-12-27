import { useState } from 'react'

import type { TrackerCard } from '@shared/tracker'
import type { TrackerSubtask } from '@shared/tracker-subtasks'

import { useSubtaskActions } from '../subtask.actions'
import type { SubtaskActions } from '../SubtaskEditor/SubtaskEditor.types'

/** Подзадачи карточки на доске: каждая правка уходит сразу (ADR 0296). */
export const useCardSubtasks = (card: TrackerCard): SubtaskActions => {
  const { add, move, update, remove, extract } = useSubtaskActions(card)

  return {
    add: (items) => void add(items),
    move: (id, beforeId) => void move(id, beforeId),
    update: (id, fields) => void update(id, fields),
    remove: (id) => void remove(id),
    extract: (id) => void extract(id),
  }
}

/** Подзадачи новой карточки: копятся в форме и встают на доску вместе с ней. */
export const useSubtaskDrafts = (): { drafts: TrackerSubtask[]; draftActions: SubtaskActions } => {
  const [drafts, setDrafts] = useState<TrackerSubtask[]>([])

  return {
    drafts,
    draftActions: {
      add: (items) =>
        setDrafts((current) => [
          ...current,
          ...items.map((one) => ({
            done: false,
            due: null,
            waits: '',
            ...one,
            id: crypto.randomUUID(),
          })),
        ]),
      move: (id, beforeId) =>
        setDrafts((current) => {
          const moved = current.filter((one) => one.id === id)
          const rest = current.filter((one) => one.id !== id)
          const at = beforeId === null ? rest.length : rest.findIndex((one) => one.id === beforeId)

          return [...rest.slice(0, at), ...moved, ...rest.slice(at)]
        }),
      update: (id, fields) =>
        setDrafts((current) => current.map((one) => (one.id === id ? { ...one, ...fields } : one))),
      remove: (id) => setDrafts((current) => current.filter((one) => one.id !== id)),
    },
  }
}
