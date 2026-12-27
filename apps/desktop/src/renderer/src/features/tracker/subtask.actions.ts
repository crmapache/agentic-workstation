import type { TrackerCard, TrackerBoard } from '@shared/tracker'
import type {
  TrackerSubtaskOp,
  TrackerSubtaskDraft,
  TrackerSubtaskFields,
} from '@shared/tracker-subtasks'

import { useTrackerActions } from './tracker.actions'
import { useTrackerStore } from './tracker.store'

/** День карточки на недельном листе после правки; undefined - она не в дне. */
const dayIn = (board: TrackerBoard, cardId: string): string | null | undefined =>
  board.lists
    .flatMap((list) => list.groups)
    .find((group) => group.isDay && group.tasks.some((one) => one.id === cardId))?.day

/**
 * Правки подзадач карточки (ADR 0296) - по одной, с плитки и из окна. Карточка, которая от правки
 * переехала на другой день недели, подсвечивается на новом месте: иначе она пропала бы из-под руки.
 */
export const useSubtaskActions = (card: TrackerCard) => {
  const { apply } = useTrackerActions()
  const light = useTrackerStore((state) => state.light)

  const run = async (op: TrackerSubtaskOp) => {
    const { ok, board } = await apply(op)
    const day = board ? dayIn(board, card.id) : undefined

    if (day !== undefined && day !== (card.day?.date ?? null)) light(card.id)

    return ok
  }

  return {
    add: (items: TrackerSubtaskDraft[]) => run({ kind: 'subtask.create', cardId: card.id, items }),
    update: (id: string, fields: Partial<TrackerSubtaskFields>) =>
      run({ kind: 'subtask.update', id, fields }),
    move: (id: string, beforeId: string | null) => run({ kind: 'subtask.move', id, beforeId }),
    remove: (id: string) => run({ kind: 'subtask.delete', id }),
    extract: (id: string) => run({ kind: 'subtask.extract', id }),
  }
}
