import type { TrackerSubtask } from '@shared/tracker-subtasks'
import { cardDay, openSubtasks, subtaskProgress } from '@shared/tracker-subtasks'

import { dueWords, isOverdue } from './tracker-comment-views'

/**
 * Подзадачи карточки для модели (ADR 0296). Ключи - как аргументы tracker_subtasks: что прочла, то и
 * пишет. Пустое не пишется.
 */

/** Подзадача целиком; id - по нему её отмечают и правят. */
export const subtaskView = (subtask: TrackerSubtask) => ({
  id: subtask.id,
  text: subtask.text,
  ...(subtask.done && { done: true }),
  ...(subtask.due && { due: dueWords(subtask.due) }),
  ...(!subtask.done && subtask.due && isOverdue(subtask.due) && { overdue: true }),
  ...(subtask.waits && { waits_for: subtask.waits }),
})

/** Все подзадачи - там, где карточку читают: tracker_card, tracker_group и ответ правки. */
export const subtaskList = (subtasks: readonly TrackerSubtask[]) =>
  subtasks.length > 0 ? { subtasks: subtasks.map(subtaskView) } : {}

/**
 * Подзадачи коротко - на доске: сколько сделано, ближайший день среди неотмеченных и чего ждут.
 * Доску читают целиком каждый день, и тексты сотен шагов в ней - лишнее.
 */
export const subtasksBrief = (subtasks: readonly TrackerSubtask[]) => {
  if (subtasks.length === 0) return {}

  const { done, count } = subtaskProgress(subtasks)
  const open = openSubtasks(subtasks)
  const next = cardDay({ done: false, due: null, subtasks: open })
  const waits = open.flatMap((one) => (one.waits ? [one.waits] : []))

  return {
    subtasks: {
      done,
      total: count,
      ...(next && { next: dueWords(next) }),
      ...(next && isOverdue(next) && { overdue: true }),
      ...(waits.length > 0 && { waits_for: waits }),
    },
  }
}
