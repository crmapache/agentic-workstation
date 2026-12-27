import type { TrackerOp, TrackerRepeated } from '@shared/tracker'
import { BOARD_COLUMNS, TRACKER_LIMITS, TRACKER_TEMPLATES } from '@shared/tracker'

import { rerank, rankBefore, rankBetween } from '../cloud/sync-rank'
import { moveCard, createCard, updateCard } from './tracker-card-ops'
import { commentOp } from './tracker-comment-ops'
import { textOf, titleOf, TrackerError } from './tracker-fields'
import { doneColumn } from './tracker-groups'
import type { OpContext } from './tracker-guards'
import {
  own,
  openList,
  openBoard,
  openGroup,
  openLists,
  openBranch,
  slotBefore,
} from './tracker-guards'
import { refOf, flagOf, valueOf, numberOf } from './tracker-records'
import { subtaskOp, settleSubtasks } from './tracker-subtask-ops'
import { TrackerTree } from './tracker-tree'

type ListCreate = Extract<TrackerOp, { kind: 'list.create' }>

/** Что сделала правка: id созданного, id удалённого и сдвиг повторяющейся (для «Undo»). */
export type OpDone = {
  created: string | null
  removed: string[]
  repeated: TrackerRepeated | null
}

const done = (
  created: string | null = null,
  removed: string[] = [],
  repeated: TrackerRepeated | null = null,
): OpDone => ({ created, removed, repeated })

/** Удалить запись с потомками: отметки, а не стирание - для облака и «Undo». */
const remove = (ctx: OpContext, tree: TrackerTree, id: string): string[] => {
  const ids = [id, ...tree.descendants(id)]

  for (const one of ids) ctx.book.write(one, { deleted: true }, true)

  return ids
}

const textFields = (op: { title?: string; subtitle?: string }) => ({
  title: op.title === undefined ? undefined : titleOf(op.title),
  subtitle: op.subtitle === undefined ? undefined : textOf(op.subtitle, TRACKER_LIMITS.subtitle),
})

/** Колонка сделанного на листе одна: прежняя перестаёт ею быть. */
const oneDone = (ctx: OpContext, tree: TrackerTree, listId: string, columnId: string) => {
  for (const { id, record } of tree.children(listId, 'group')) {
    if (id !== columnId && flagOf(record, 'done')) ctx.book.write(id, { done: false }, true)
  }
}

/** Новый лист; канбан - сразу с колонками. */
const createList = (ctx: OpContext, tree: TrackerTree, op: ListCreate): string => {
  const { book, spaceId } = ctx
  // Все названия проверяются до первой записи: отказ не оставит лист без части колонок.
  const columns =
    op.template === 'board'
      ? (op.columns ?? BOARD_COLUMNS).map((one) => ({
          title: titleOf(one.title),
          done: one.done === true,
        }))
      : []
  const listId = book.create('project', {
    space: spaceId,
    title: titleOf(op.title),
    description: textOf(op.description ?? '', TRACKER_LIMITS.description),
    template: op.template,
    rank: rankBefore(tree.children(spaceId, 'project'), null),
    archivedAt: null,
  })
  const doneAt = columns.findIndex((one) => one.done)
  let rank: string | null = null

  columns.forEach((column, index) => {
    rank = rankBetween(rank, null)
    book.create('group', {
      flow: listId,
      title: column.title,
      subtitle: '',
      done: index === doneAt,
      rank,
    })
  })

  return listId
}

const listOps = (ctx: OpContext, tree: TrackerTree, op: TrackerOp): OpDone | null => {
  const { book, spaceId } = ctx

  switch (op.kind) {
    case 'list.create':
      if (!TRACKER_TEMPLATES.includes(op.template)) throw new TrackerError('badTemplate')
      if (op.template === 'week' && op.columns) throw new TrackerError('notBoard')

      return done(createList(ctx, tree, op))
    case 'list.update':
      own(ctx, tree, op.id, 'project')
      book.write(op.id, {
        title: op.title === undefined ? undefined : titleOf(op.title),
        description:
          op.description === undefined
            ? undefined
            : textOf(op.description, TRACKER_LIMITS.description),
      })

      return done()
    case 'list.move':
      openList(ctx, tree, op.id)
      book.write(op.id, {
        rank: slotBefore(
          ctx,
          openLists(tree, spaceId).filter((one) => one.id !== op.id),
          op.beforeId,
        ),
      })

      return done()
    case 'list.archive':
      openList(ctx, tree, op.id)
      book.write(op.id, { archivedAt: ctx.now })

      return done()
    case 'list.restore':
    case 'list.purge': {
      const list = own(ctx, tree, op.id, 'project')

      if (numberOf(list, 'archivedAt') === null) throw new TrackerError('notArchived')
      if (op.kind === 'list.restore') {
        book.write(op.id, {
          archivedAt: null,
          rank: rankBefore(openLists(tree, spaceId), null),
        })

        return done()
      }

      return done(null, remove(ctx, tree, op.id))
    }
    default:
      return null
  }
}

/**
 * Открытые задачи группы по присланному порядку; чужие id пропускаются, а задачи, которых в нём нет,
 * встают за ним как стояли: пока ИИ сортировал, их могли добавить. Сделанные и так внизу (ADR 0295),
 * их место - только память, куда вернуться.
 */
const sortGroup = (ctx: OpContext, tree: TrackerTree, groupId: string, order: string[]) => {
  const tasks = tree.tasks(groupId).filter(({ record }) => !flagOf(record, 'done'))
  const places = new Map([...new Set(order)].map((id, index) => [id, index]))
  const placeOf = (id: string) => places.get(id) ?? places.size
  // Сортировка устойчива: у задач вне порядка место одно, и они остаются как стояли.
  const sorted = [...tasks].sort((a, b) => placeOf(a.id) - placeOf(b.id))

  for (const [id, rank] of rerank(sorted)) ctx.book.write(id, { rank }, true)
}

const groupOps = (ctx: OpContext, tree: TrackerTree, op: TrackerOp): OpDone | null => {
  const { book } = ctx

  switch (op.kind) {
    case 'group.create': {
      const list = openBoard(ctx, tree, op.listId)
      const id = book.create('group', {
        flow: op.listId,
        ...textFields({ subtitle: '', ...op }),
        done: op.done === true,
        rank: rankBefore(tree.children(op.listId, 'group'), null),
      })

      // Лист прежней версии IDE без единого потока шаблона не имеет: с колонкой он - канбан.
      if (valueOf(list, 'template') === undefined) book.write(list.id, { template: 'board' }, true)
      if (op.done) oneDone(ctx, tree, op.listId, id)

      return done(id)
    }
    case 'group.update': {
      const column = openBranch(ctx, tree, op.id, 'group')

      book.write(op.id, { ...textFields(op), done: op.done })
      if (op.done) oneDone(ctx, tree, refOf(column, 'flow') ?? '', op.id)

      return done()
    }
    case 'group.move': {
      const column = openBranch(ctx, tree, op.id, 'group')

      openBoard(ctx, tree, op.listId)
      // Переехала на другой лист, где колонка сделанного уже есть: там она - обычная.
      const loses =
        refOf(column, 'flow') !== op.listId &&
        flagOf(column, 'done') &&
        doneColumn(tree, op.listId) !== null

      book.write(op.id, {
        flow: op.listId,
        rank: slotBefore(
          ctx,
          tree.children(op.listId, 'group').filter((one) => one.id !== op.id),
          op.beforeId,
        ),
        ...(loses && { done: false }),
      })

      return done()
    }
    case 'group.sort':
      openGroup(ctx, tree, op.id)
      sortGroup(ctx, tree, op.id, op.order)

      return done()
    case 'group.delete':
      openBranch(ctx, tree, op.id, 'group')

      return done(null, remove(ctx, tree, op.id))
    default:
      return null
  }
}

/** «Undo» удаления; вернувшаяся неотмеченная подзадача открывает свою закрытую карточку. */
const undelete = (ctx: OpContext, tree: TrackerTree, ids: readonly string[]) => {
  const own = ids.flatMap((id) => {
    const record = tree.get(id)

    return record && tree.spaceOf(id) === ctx.spaceId ? [record] : []
  })
  const cards = own.flatMap((record) => {
    const card = record.kind === 'subtask' && tree.alive(refOf(record, 'card') ?? '', 'card')

    return card ? [{ card, was: tree.dateOf(card) }] : []
  })

  for (const { id } of own) ctx.book.write(id, { deleted: false }, true)
  for (const { card, was } of cards) settleSubtasks(ctx, card, was)
}

const cardOps = (ctx: OpContext, tree: TrackerTree, op: TrackerOp): OpDone | null => {
  switch (op.kind) {
    case 'card.create':
      return done(createCard(ctx, tree, op))
    case 'card.update':
      return done(
        null,
        [],
        updateCard(ctx, tree, own(ctx, tree, op.id, 'card'), op.fields, op.finish),
      )
    case 'card.move':
      return done(null, [], moveCard(ctx, tree, op))
    case 'card.delete':
      own(ctx, tree, op.id, 'card')

      return done(null, remove(ctx, tree, op.id))
    case 'undelete':
      undelete(ctx, tree, op.ids)

      return done()
    default:
      return null
  }
}

/**
 * Применить правку к доске пространства. Отказ - TrackerError с кодом; книга при отказе не
 * тронута: проверки идут до первой записи. Окно и модель получают одну перерисовку на правку.
 */
export const applyOp = (ctx: OpContext, op: TrackerOp): OpDone => {
  const tree = new TrackerTree(ctx.book.records())
  const erase = (id: string) => remove(ctx, tree, id)
  const inside = commentOp(ctx, tree, op, erase) ?? subtaskOp(ctx, tree, op, erase)
  const result =
    (inside && done(inside.created, inside.removed)) ??
    listOps(ctx, tree, op) ??
    groupOps(ctx, tree, op) ??
    cardOps(ctx, tree, op) ??
    done()

  ctx.book.commit()

  return result
}
