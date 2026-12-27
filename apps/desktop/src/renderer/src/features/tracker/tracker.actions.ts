import type { TrackerOp, TrackerBoard, TrackerSendRequest } from '@shared/tracker'
import { useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { QUERY_KEYS } from '../../state/query-keys'
import { useActiveProject } from '../../state/workspace.queries'
import { useTrackerStore } from './tracker.store'
import type { TrackerUndo, TrackerApplied } from './tracker.types'

/** Чем было удалённое правкой: подпись карточки «Undo». */
const undoKindOf = (
  op: TrackerOp,
): Exclude<NonNullable<TrackerUndo>['kind'], 'repeat' | 'sort'> | null =>
  op.kind === 'card.delete'
    ? 'card'
    : op.kind === 'group.delete'
      ? 'group'
      : op.kind === 'comment.delete'
        ? 'comment'
        : op.kind === 'subtask.delete'
          ? 'subtask'
          : null

/** Правка, которой карточку закрывают: на неё отвечает вопрос об оставшихся подзадачах. */
const isClosing = (op: TrackerOp) =>
  (op.kind === 'card.update' || op.kind === 'card.move') && !op.finish

/**
 * Правки доски открытого проекта. Ответ главного процесса - новая доска, она сразу в кэш; отказ
 * - уведомлением в углу, а отказ закрыть карточку с неотмеченными подзадачами - вопросом (ADR 0296),
 * откуда бы её ни закрывали: галочкой, переносом, статусом. Удаление карточки, колонки, комментария
 * или подзадачи и отметка «сделано» у повторяющейся карточки предлагают «Undo».
 */
export const useTrackerActions = () => {
  const project = useActiveProject()
  const queryClient = useQueryClient()
  const fail = useTrackerStore((state) => state.fail)
  const offerUndo = useTrackerStore((state) => state.offerUndo)
  const dismiss = useTrackerStore((state) => state.dismiss)
  const askClose = useTrackerStore((state) => state.askClose)
  const put = (board: TrackerBoard) =>
    queryClient.setQueryData(QUERY_KEYS.trackerBoard(board.projectPath), board)

  /**
   * Правка доски открытого проекта или названного (projectId - «Undo» в проекте, где удаляли);
   * ответ - удалась ли, id созданного и новая доска.
   */
  const apply = async (op: TrackerOp, projectId = project?.id): Promise<TrackerApplied> => {
    if (!projectId) return { ok: false, created: null, board: null }

    const outcome = await invoke('tracker:apply', { projectId, op })

    if (!outcome.ok) {
      if (outcome.code === 'openSubtasks' && 'id' in op && isClosing(op)) {
        if (await askClose(op.id)) return apply({ ...op, finish: true } as TrackerOp, projectId)
      } else fail(outcome.code)

      return { ok: false, created: null, board: null }
    }

    put(outcome.board)

    const kind = undoKindOf(op)

    if (kind && outcome.removed.length > 0) offerUndo({ ids: outcome.removed, kind, projectId })
    if (outcome.repeated)
      offerUndo({
        kind: 'repeat',
        due: outcome.repeated.due,
        ops: outcome.repeated.undo,
        projectId,
      })

    return { ok: true, created: outcome.created, board: outcome.board }
  }

  /**
   * Отправка в очередь сценариев; ответ - id очереди или null при отказе. Удача молчит: карточка
   * сама получает метку прогона (ADR 0220) - и снимает из угла отказ прошлой попытки.
   */
  const send = async (request: TrackerSendRequest): Promise<string | null> => {
    if (!project) return null

    const outcome = await invoke('tracker:send', { projectId: project.id, ...request })

    if (!outcome.ok) {
      fail(outcome.code)

      return null
    }

    put(outcome.board)
    dismiss()

    return outcome.queueId
  }

  return { apply, send }
}
