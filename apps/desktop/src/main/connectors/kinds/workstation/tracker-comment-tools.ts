import { isAbsolute } from 'node:path'

import type { TrackerOp } from '@shared/tracker'
import { COMMENT_LIMITS } from '@shared/tracker-comments'

import { MAX_FILE_BYTES } from '@agentic-workstation/cloud-protocol/api'

import { stringArg, ArgumentError } from '../native-tools'
import type { NativeCall, NativeTool } from '../native-tools'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { callAuthor } from './call-author'
import { cardIdArg, pathsWith, placeOfPath, trackerPlaceOf } from './tracker-args'
import { CARD_STYLE, checkCommentStyle } from './tracker-card-style'
import { TRACKER_CHECKS_TOOL } from './tracker-checks-tool'
import { dueArg } from './tracker-due-arg'
import { PROJECT_ARG } from './workstation-args'
import { trackerError } from './workstation-words'

/**
 * Комментарии карточки для модели (ADR 0236): лог работы под описанием задачи. Описание меняется, когда
 * поменялась сама задача (ADR 0298); всё новое модель дописывает комментарием, один - одна мысль. То, чего ждут или проверяют к сроку, -
 * подзадача (ADR 0296); открытые комментарии прежних досок (ADR 0237) живут, пока их не закроют, -
 * новых не заводят.
 */

const DUE_ARG = {
  type: 'string',
  description: 'When to check it: YYYY-MM-DD or YYYY-MM-DD HH:MM, local time. Empty clears it.',
}

/** Пути файлов: абсолютные строки, не больше потолка комментария. */
const filesArg = (args: Record<string, unknown>): string[] => {
  const value = args['files']

  if (value === undefined) return []
  if (
    !Array.isArray(value) ||
    value.length > COMMENT_LIMITS.files ||
    value.some((one) => typeof one !== 'string' || !isAbsolute(one))
  )
    throw new ArgumentError(
      `files: absolute paths of files, up to ${COMMENT_LIMITS.files} - screenshots, photos, documents.`,
    )

  return value as string[]
}

/**
 * Запись трекера (карточка или комментарий) на доске названного проекта или там, где она лежит, -
 * своя доска первой.
 */
const placeOf = (
  args: Record<string, unknown>,
  call: NativeCall,
  ports: WorkstationPorts,
  id: string,
  key: string,
) => {
  const paths = pathsWith(id, call, ports)
  const place =
    args['project'] === undefined
      ? paths[0] === undefined
        ? null
        : placeOfPath(paths[0], ports)
      : trackerPlaceOf(args, call, ports)

  if (!place || !paths.includes(place.rootPath))
    throw new ArgumentError(
      `${key}: not on the boards this conversation may see - read the card with tracker_card first.`,
    )

  return place
}

/** Правка комментария от имени агента, который зовёт; отказ - словами. */
const commentApply = async (
  args: Record<string, unknown>,
  call: NativeCall,
  ports: WorkstationPorts,
  op: Extract<TrackerOp, { id: string }>,
) => {
  const place = placeOf(args, call, ports, op.id, 'comment')
  const outcome = await ports.tracker.apply(place, op, await callAuthor(ports, call))

  if (!outcome.ok) throw trackerError(outcome.code, 'comment')

  return { comment_id: op.id, done: true }
}

const COMMENT_ARG = { type: 'string', description: 'The comment id from tracker_card.' }

export const TRACKER_COMMENT_TOOLS: NativeTool<WorkstationPorts>[] = [
  {
    name: 'tracker_comment',
    description: [
      'Add a comment to a tracker card - its log: progress, a finding, a result, a decision. One comment is one thought, the first phrase says it; several thoughts are several comments. The task itself changed (another result, another scope) - rewrite the description (tracker_save_card) and say here what changed.',
      'Something to do or check by a date - waiting for an answer, a promise made, a check later - is not a comment but a subtask with due and waits_for (tracker_subtasks); when the answer comes, quote it here with a link.',
      "Text is Markdown. files - absolute paths of screenshots, photos, logs or documents on this computer: they are copied into the card, synced to the user's cloud encrypted and shown under the comment.",
    ].join(' '),
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        card: {
          type: 'string',
          description: 'The link aw://tracker/card/<id>, the card id or its number (#412).',
        },
        project: PROJECT_ARG,
        text: {
          type: 'string',
          description: `Up to ${CARD_STYLE.comment} characters of your own words; a message quoted in full (lines with >) does not count, up to ${CARD_STYLE.quoted} together.`,
        },
        files: {
          type: 'array',
          items: { type: 'string' },
          description: `Absolute paths, up to ${COMMENT_LIMITS.files} files of up to ${MAX_FILE_BYTES / 1024 / 1024} MB each.`,
        },
      },
      required: ['card'],
    },
    run: async (args, ports, call) => {
      const id = cardIdArg(stringArg(args, 'card', true), ports)
      const place = placeOf(args, call, ports, id, 'card')
      const text = typeof args['text'] === 'string' ? args['text'] : ''
      const paths = filesArg(args)

      // Прежний открытый комментарий: отказ, а не молчаливая запись в лог, - иначе ожидание пропало бы.
      if (args['open'] === true || args['due'] !== undefined)
        throw new ArgumentError(
          'open, due: there are no new open comments. What has to be done or checked by a date, or waits for someone, is a subtask of the card: tracker_subtasks, add: { text, due, waits_for }.',
        )
      if (!text.trim() && paths.length === 0) throw trackerError('emptyComment')

      checkCommentStyle(text)

      const staged = await ports.tracker.stagePaths(paths)
      const fileIds = staged.files.map((file) => file.id)

      // Отказ - ни комментария, ни копий: положенные файлы уходят с диска, повтор не множит их.
      if (staged.refused.length > 0) {
        await ports.tracker.discardStaged(fileIds)

        throw new ArgumentError(
          `files: not attached - ${staged.refused.join(', ')}: not a file or over ${MAX_FILE_BYTES / 1024 / 1024} MB. Nothing was added.`,
        )
      }

      const outcome = await ports.tracker.apply(
        place,
        { kind: 'comment.create', cardId: id, text, fileIds },
        await callAuthor(ports, call),
      )

      if (!outcome.ok) {
        await ports.tracker.discardStaged(fileIds)

        throw trackerError(outcome.code, 'comment')
      }

      return {
        comment_id: outcome.created,
        card: id,
        ...(staged.files.length > 0 && { files: staged.files.map((file) => file.name) }),
      }
    },
  },
  {
    name: 'tracker_update_comment',
    description:
      'An open comment of an older board: move its check date (due) or make it a plain entry of the log (open: false), once it is a subtask instead. New open comments are not made. The text of the log is not rewritten: news goes into a new comment.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        comment: COMMENT_ARG,
        project: PROJECT_ARG,
        open: { type: 'boolean' },
        due: DUE_ARG,
      },
      required: ['comment'],
    },
    run: (args, ports, call) => {
      const id = stringArg(args, 'comment', true)
      const due = args['due'] === undefined ? undefined : dueArg(args['due'])

      if (args['open'] === true)
        throw new ArgumentError(
          'open: there are no new open comments - add a subtask (tracker_subtasks) instead.',
        )
      if (args['open'] === undefined && due === undefined)
        throw new ArgumentError('Give open: false or due: there is nothing else to change.')

      return commentApply(args, call, ports, {
        kind: 'comment.update',
        id,
        ...(args['open'] === false && { open: false as const }),
        ...(due !== undefined && { due }),
      })
    },
  },
  {
    name: 'tracker_resolve_comment',
    description:
      'Resolve an open comment: it was answered or done. text says how, with the source - a quote of the answer and a link to the message, the commit or the page. The comment stays in the log, marked resolved.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        comment: COMMENT_ARG,
        project: PROJECT_ARG,
        text: {
          type: 'string',
          description: `Up to ${CARD_STYLE.comment} characters, quotes (lines with >) not counted.`,
        },
      },
      required: ['comment', 'text'],
    },
    run: (args, ports, call) => {
      const text = stringArg(args, 'text', true)

      checkCommentStyle(text)

      return commentApply(args, call, ports, {
        kind: 'comment.resolve',
        id: stringArg(args, 'comment', true),
        text,
      })
    },
  },
  {
    name: 'tracker_reopen_comment',
    description:
      'Open a resolved comment again: it turned out not to be done. Its resolution is cleared; say why in a new comment.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: { comment: COMMENT_ARG, project: PROJECT_ARG },
      required: ['comment'],
    },
    run: (args, ports, call) =>
      commentApply(args, call, ports, {
        kind: 'comment.reopen',
        id: stringArg(args, 'comment', true),
      }),
  },
  TRACKER_CHECKS_TOOL,
]
