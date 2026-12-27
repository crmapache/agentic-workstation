import type { TrackerOp } from '@shared/tracker'
import type { TrackerSubtaskOp } from '@shared/tracker-subtasks'
import { openSubtasks } from '@shared/tracker-subtasks'

import { addSubtasks } from './tracker-card-ops'
import { openAgain } from './tracker-complete'
import { absorbCard, extractSubtask } from './tracker-convert-ops'
import { followDay } from './tracker-day'
import { TrackerError } from './tracker-fields'
import type { OpContext } from './tracker-guards'
import { openBranch, slotBefore } from './tracker-guards'
import type { TrackerRecord } from './tracker-records'
import { refOf, flagOf, textOf } from './tracker-records'
import { subtasksOf, tickFields, subtaskDraftsOf, subtaskFieldsOf } from './tracker-subtasks'
import { TrackerTree } from './tracker-tree'

/**
 * Правки подзадач (ADR 0296) - по одной записи: чужая отметка от них не страдает. Править их можно и
 * у карточки, закрытой сценарием (ADR 0110): прогон сам отмечает сделанное и дописывает найденное.
 */

type OpResult = { created: string | null; removed: string[] }

/** Живая подзадача своей доски и её карточка; архивный лист - отказ. */
const ownSubtask = (ctx: OpContext, tree: TrackerTree, id: string) => {
  const subtask = openBranch(ctx, tree, id, 'subtask')
  const card = tree.alive(refOf(subtask, 'card') ?? '', 'card')

  if (!card) throw new TrackerError('notFound')

  return { subtask, card }
}

/**
 * После правки подзадач: сделанная карточка, у которой появилась неотмеченная, снова открыта -
 * закрытой с несделанным шагом она не бывает, - а сменившая день встаёт в него последней. Дерево
 * строится заново: в прежнем новых подзадач нет.
 */
export const settleSubtasks = (ctx: OpContext, card: TrackerRecord, was: string | null) => {
  const tree = new TrackerTree(ctx.book.records())

  if (flagOf(card, 'done') && openSubtasks(subtasksOf(tree, card.id)).length > 0)
    openAgain(ctx.book, tree, card)

  followDay(ctx, tree, card, was)
}

const createSubtasks = (
  ctx: OpContext,
  tree: TrackerTree,
  op: Extract<TrackerSubtaskOp, { kind: 'subtask.create' }>,
): string | null => {
  const card = openBranch(ctx, tree, op.cardId, 'card')
  const siblings = tree.children(card.id, 'subtask')
  const items = subtaskDraftsOf(op.items, siblings.length)
  const next = siblings.find((one) => one.id === op.beforeId)
  const was = tree.dateOf(card)

  if (items.length === 0) throw new TrackerError('badSubtask')

  const first = slotBefore(ctx, siblings, next?.id ?? null)
  // Место соседа - после slotBefore: он мог развести соседей с одним местом.
  const [created = null] = addSubtasks(
    ctx,
    card.id,
    items,
    first,
    next ? textOf(next.record, 'rank') : null,
  )

  settleSubtasks(ctx, card, was)

  return created
}

const none: OpResult = { created: null, removed: [] }

/** Правка подзадачи или null - правка не про них. remove - удалить запись отметкой. */
export const subtaskOp = (
  ctx: OpContext,
  tree: TrackerTree,
  op: TrackerOp,
  remove: (id: string) => string[],
): OpResult | null => {
  switch (op.kind) {
    case 'subtask.create':
      return { created: createSubtasks(ctx, tree, op), removed: [] }
    case 'subtask.update': {
      const { subtask, card } = ownSubtask(ctx, tree, op.id)
      const fields = subtaskFieldsOf(op.fields)
      const was = tree.dateOf(card)

      ctx.book.write(
        subtask.id,
        {
          ...fields,
          ...(fields.done !== undefined && tickFields(subtask, card, fields.done)),
        },
        true,
      )
      settleSubtasks(ctx, card, was)

      return none
    }
    case 'subtask.move': {
      const { subtask, card } = ownSubtask(ctx, tree, op.id)
      const siblings = tree.children(card.id, 'subtask').filter((one) => one.id !== op.id)

      ctx.book.write(subtask.id, { rank: slotBefore(ctx, siblings, op.beforeId) }, true)

      return none
    }
    case 'subtask.delete': {
      const { subtask, card } = ownSubtask(ctx, tree, op.id)
      const was = tree.dateOf(card)
      const removed = remove(subtask.id)

      settleSubtasks(ctx, card, was)

      return { created: null, removed }
    }
    case 'subtask.extract': {
      const { subtask, card } = ownSubtask(ctx, tree, op.id)
      const was = tree.dateOf(card)
      const created = extractSubtask(ctx, tree, subtask, card)
      const removed = remove(subtask.id)

      // Чем она стала: правка, сделанная в ней на другом компьютере, найдёт карточку (tracker-heirs.ts).
      ctx.book.write(subtask.id, { became: created }, true)
      settleSubtasks(ctx, card, was)

      return { created, removed }
    }
    case 'card.absorb': {
      const into = openBranch(ctx, tree, op.intoId, 'card')
      const was = tree.dateOf(into)
      const { created, removed } = absorbCard(ctx, tree, op)

      settleSubtasks(ctx, into, was)

      return { created, removed }
    }
    default:
      return null
  }
}
