import type { TrackerDue } from '@shared/tracker'
import type { TrackerCommentOp, TrackerStagedFile } from '@shared/tracker-comments'
import { COMMENT_LIMITS } from '@shared/tracker-comments'

import { authorText, sourceValue, resolutionValue } from './tracker-authors'
import { dueOf, textOf, TrackerError } from './tracker-fields'
import type { OpContext } from './tracker-guards'
import { openBranch } from './tracker-guards'
import { valueOf } from './tracker-records'
import type { TrackerRecord } from './tracker-records'
import type { TrackerTree } from './tracker-tree'

/**
 * Правки комментариев карточки (ADR 0236). Комментарий - запись под карточкой, его файлы - записи
 * под ним: удаление карточки уносит их каскадом, «Undo» возвращает, правки двух машин сливаются по
 * полю, как у всей доски. Комментировать можно и закрытую карточку (ADR 0110): это не правка её
 * полей, а лог работы над ней. Архивный проект не комментируют - его доску не видно. Открытый пункт
 * (ADR 0237) - комментарий со статусом open и, если надо, сроком. Новых не заводят: шаг, который
 * ждут, - подзадача (ADR 0296), а прежние живут, пока их не решат. Решение пишет статус и пояснение
 * одной правкой, поэтому встречные «решить» и «открыть снова» двух машин сходятся на поздней целиком.
 */

/** Где правке взять файлы, которые окно или модель уже положили в папку файлов трекера. */
export type StagedFiles = {
  take: (id: string) => TrackerStagedFile | null
  giveBack: (file: TrackerStagedFile) => void
}

/** Текст комментария: может быть пустым, если есть файлы. */
const commentText = (value: string): string => textOf(value, COMMENT_LIMITS.text)

/**
 * Файлы новой правки по id - все или ни одного: не найденный (не клали, уже приложили, IDE
 * перезапустилась) - отказ, взятые до него возвращаются, правку можно повторить.
 */
const takeFiles = (files: StagedFiles | null, ids: readonly string[]): TrackerStagedFile[] => {
  const unique = [...new Set(ids)]

  if (unique.length > COMMENT_LIMITS.files) throw new TrackerError('badFile')

  const taken: TrackerStagedFile[] = []

  for (const id of unique) {
    const file = files?.take(id) ?? null

    if (!file) {
      for (const one of taken) files?.giveBack(one)

      throw new TrackerError('badFile')
    }

    taken.push(file)
  }

  return taken
}

/** Запись лога карточки от того, кто правит; возвращает её id. */
export const writeLog = (ctx: OpContext, cardId: string, text: string): string =>
  ctx.book.create('comment', {
    card: cardId,
    text,
    author: authorText(ctx.author),
    via: sourceValue(ctx.author),
    createdAt: ctx.now,
    editedAt: null,
    status: null,
    due: null,
    resolution: null,
  })

const createComment = (
  ctx: OpContext,
  tree: TrackerTree,
  op: Extract<TrackerCommentOp, { kind: 'comment.create' }>,
): string => {
  openBranch(ctx, tree, op.cardId, 'card')

  const text = commentText(op.text)

  if (!text && (op.fileIds ?? []).length === 0) throw new TrackerError('emptyComment')

  const files = takeFiles(ctx.files, op.fileIds ?? [])
  const id = writeLog(ctx, op.cardId, text)

  // Запись файла - под id положенного файла: под ним его байты лежат в папке трекера.
  files.forEach((file, order) => {
    ctx.book.create(
      'file',
      {
        comment: id,
        name: file.name,
        size: file.size,
        type: file.type,
        order,
      },
      file.id,
    )
  })

  return id
}

/** Поправить текст и убрать файлы; пустой комментарий не остаётся - его удаляют целиком. */
const updateComment = (
  ctx: OpContext,
  tree: TrackerTree,
  op: Extract<TrackerCommentOp, { kind: 'comment.update' }>,
): string[] => {
  const record = openBranch(ctx, tree, op.id, 'comment')
  const files = tree.children(op.id, 'file')
  const removed = files.filter((one) => op.removeFileIds?.includes(one.id)).map((one) => one.id)
  const text = op.text === undefined ? undefined : commentText(op.text)
  const left = text ?? (typeof record.fields.text?.[0] === 'string' ? record.fields.text[0] : '')

  if (!left && files.length === removed.length) throw new TrackerError('emptyComment')

  const status = statusOf(record)
  const fields = checkFields(status, op)

  for (const id of removed) ctx.book.write(id, { deleted: true }, true)

  if (ctx.book.write(op.id, { text }, true)) ctx.book.write(op.id, { editedAt: ctx.now }, true)

  ctx.book.write(op.id, fields, true)

  return removed
}

/** Статус пункта в записи; незнакомое и пустое - запись лога. */
export const statusOf = (record: TrackerRecord): 'open' | 'resolved' | null => {
  const value = valueOf(record, 'status')

  return value === 'open' || value === 'resolved' ? value : null
}

/**
 * Что правка меняет в пункте: открытый - в запись лога (решённый - сначала открыть снова, иначе
 * пропала бы его строка решения) и срок - только у пункта.
 */
const checkFields = (
  status: 'open' | 'resolved' | null,
  op: Extract<TrackerCommentOp, { kind: 'comment.update' }>,
): { status?: null; due?: TrackerDue | null } => {
  const isLog = op.open === false

  if (isLog && status === 'resolved') throw new TrackerError('notOpen')
  if (op.due && (isLog || status === null)) throw new TrackerError('notOpen')
  if (isLog) return { status: null, due: null }

  return op.due !== undefined && status !== null ? { due: dueOf(op.due) } : {}
}

/** Решить открытый пункт: статус, кто, когда и как - одной правкой. */
const resolveComment = (
  ctx: OpContext,
  tree: TrackerTree,
  op: Extract<TrackerCommentOp, { kind: 'comment.resolve' }>,
) => {
  const record = openBranch(ctx, tree, op.id, 'comment')

  if (statusOf(record) !== 'open') throw new TrackerError('notOpen')

  const text = textOf(op.text, COMMENT_LIMITS.resolution)

  ctx.book.write(
    op.id,
    { status: 'resolved', resolution: resolutionValue(ctx.author, ctx.now, text) },
    true,
  )
}

/** Открыть решённый снова: строка решения уходит - пункт снова ждёт. */
const reopenComment = (
  ctx: OpContext,
  tree: TrackerTree,
  op: Extract<TrackerCommentOp, { kind: 'comment.reopen' }>,
) => {
  const record = openBranch(ctx, tree, op.id, 'comment')

  if (statusOf(record) !== 'resolved') throw new TrackerError('notOpen')

  ctx.book.write(op.id, { status: 'open', resolution: null }, true)
}

/**
 * Правка комментария или null - правка не про комментарии. created - новый комментарий; removed -
 * что ушло (файлы правки, комментарий с файлами): «Undo» возвращает их undelete.
 */
export const commentOp = (
  ctx: OpContext,
  tree: TrackerTree,
  op: TrackerCommentOp | { kind: string },
  remove: (id: string) => string[],
): { created: string | null; removed: string[] } | null => {
  const comment = op as TrackerCommentOp

  switch (comment.kind) {
    case 'comment.create':
      return { created: createComment(ctx, tree, comment), removed: [] }
    case 'comment.update':
      return { created: null, removed: updateComment(ctx, tree, comment) }
    case 'comment.delete':
      openBranch(ctx, tree, comment.id, 'comment')

      return { created: null, removed: remove(comment.id) }
    case 'comment.resolve':
      resolveComment(ctx, tree, comment)

      return { created: null, removed: [] }
    case 'comment.reopen':
      reopenComment(ctx, tree, comment)

      return { created: null, removed: [] }
    default:
      return null
  }
}
