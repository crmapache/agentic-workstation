import type { TrackerDue } from '@shared/tracker'
import type { TrackerFile, TrackerChecks, TrackerComment } from '@shared/tracker-comments'
import { dueKey } from '@shared/tracker-repeat'

import type { FileFacts } from '../cloud/file-sync'
import { authorOf, resolutionOf } from './tracker-authors'
import { statusOf } from './tracker-comment-ops'
import { dueValue } from './tracker-fields'
import { isErased, uploadedTo } from './tracker-file-parts'
import type { TrackerRecord } from './tracker-records'
import { textOf, valueOf, numberOf } from './tracker-records'
import type { TrackerTree } from './tracker-tree'

/** Файл комментария для окна и модели: где его байты сейчас и что мешает своему уйти. */
export const fileOf = (record: TrackerRecord, facts: FileFacts): TrackerFile => {
  const erased = isErased(record)
  const local = !erased && facts.present(record.id)
  const inCloud = facts.account !== null && uploadedTo(record) === facts.account

  return {
    id: record.id,
    name: textOf(record, 'name') || 'file',
    size: numberOf(record, 'size') ?? 0,
    type: textOf(record, 'type') || 'application/octet-stream',
    state: erased ? 'erased' : local ? 'local' : inCloud ? 'cloud' : 'pending',
    uploading: local && !inCloud && !facts.stays(record.id),
    problem: local && !inCloud ? facts.problem(record.id) : null,
  }
}

/** Порядок лога - по времени записи; одно время у двух машин решает id. */
const byTime = (a: TrackerRecord, b: TrackerRecord): number =>
  (numberOf(a, 'createdAt') ?? 0) - (numberOf(b, 'createdAt') ?? 0) || a.id.localeCompare(b.id)

/** Живые комментарии карточки по времени: старые сверху, как читается лог. */
export const commentRecordsOf = (tree: TrackerTree, cardId: string): TrackerRecord[] =>
  tree
    .children(cardId, 'comment')
    .map((one) => one.record)
    .sort(byTime)

/** Комментарий для окна и модели. */
export const commentOf = (
  tree: TrackerTree,
  record: TrackerRecord,
  cardId: string,
  facts: FileFacts,
): TrackerComment => ({
  id: record.id,
  cardId,
  text: textOf(record, 'text'),
  author: authorOf(valueOf(record, 'author'), valueOf(record, 'via')),
  createdAt: numberOf(record, 'createdAt') ?? 0,
  editedAt: numberOf(record, 'editedAt'),
  files: tree
    .children(record.id, 'file')
    .map((one) => one.record)
    .sort((a, b) => (numberOf(a, 'order') ?? 0) - (numberOf(b, 'order') ?? 0))
    .map((one) => fileOf(one, facts)),
  status: statusOf(record),
  due: statusOf(record) ? dueValue(record) : null,
  resolution: statusOf(record) === 'resolved' ? resolutionOf(valueOf(record, 'resolution')) : null,
})

/**
 * Открытые пункты карточки коротко (ADR 0237): сколько и ближайший срок проверки - для плитки,
 * доски модели и мест, где видно сегодняшнее и просроченное. Пункт без срока считается, но срока
 * не даёт.
 */
export const checksOf = (tree: TrackerTree, cardId: string): TrackerChecks => {
  let open = 0
  let next: TrackerDue | null = null

  for (const { record } of tree.children(cardId, 'comment')) {
    if (statusOf(record) !== 'open') continue

    open += 1

    const due = dueValue(record)

    if (due && (!next || dueKey(due) < dueKey(next))) next = due
  }

  return { open, next }
}

/** Лог карточки целиком. */
export const commentsOf = (tree: TrackerTree, cardId: string, facts: FileFacts): TrackerComment[] =>
  commentRecordsOf(tree, cardId).map((record) => commentOf(tree, record, cardId, facts))

const two = (value: number) => String(value).padStart(2, '0')

/** Местное время записи «2026-12-18 14:05» - как его пишет человек. */
const localTime = (ms: number): string => {
  const at = new Date(ms)

  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`
}

/** Автор словами для модели: человек или провайдер с тем, откуда он (задание, сценарий, чат). */
const authorWords = (author: TrackerComment['author']): string =>
  author.kind === 'person'
    ? 'person'
    : author.via
      ? `${author.provider} (${author.via.kind} "${author.via.title}")`
      : author.provider

/** Статус пункта словами (ADR 0237): открыт и к какому сроку, решён; у записи лога - пусто. */
const checkWords = (comment: TrackerComment): string => {
  if (comment.status === 'resolved') return ' [resolved]'
  if (comment.status !== 'open') return ''

  return comment.due ? ` [open, check by ${dueWords(comment.due)}]` : ' [open]'
}

const dueWords = (due: TrackerDue): string => (due.time ? `${due.date} ${due.time}` : due.date)

/**
 * Лог карточки текстом для сценария (`{{card}}`, `{{comments}}`, ADR 0236): по комментарию на
 * абзац - время, кто написал, текст и файлы. Файл на этом компьютере - с путём (модель прочтёт
 * его сама), не отсюда - именем: его скачает tracker_card.
 */
export const logText = (
  comments: readonly TrackerComment[],
  pathOf: (file: TrackerFile) => string | null,
): string =>
  comments
    .map((comment) => {
      const who = authorWords(comment.author)
      const files = comment.files.map((file) => {
        const path = pathOf(file)

        return path ? `${file.name} (${path})` : `${file.name} (read it with tracker_card)`
      })

      return [
        `${localTime(comment.createdAt)}, ${who}${checkWords(comment)}:`,
        comment.text,
        files.length > 0 ? `Files: ${files.join(', ')}` : '',
        comment.resolution
          ? `Resolved ${localTime(comment.resolution.at)} by ${authorWords(comment.resolution.by)}: ${comment.resolution.text}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    })
    .join('\n\n')
