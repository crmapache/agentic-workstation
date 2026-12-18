import { isAbsolute } from 'node:path'

import type { TrackerOp } from '@shared/tracker'
import { COMMENT_LIMITS } from '@shared/tracker-comments'
import { cardLink } from '@shared/tracker-link'

import { MAX_FILE_BYTES } from '@agentic-workstation/cloud-protocol/api'

import { stringArg, ArgumentError } from '../native-tools'
import type { NativeCall, NativeTool } from '../native-tools'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { callAuthor } from './call-author'
import { dueArg, cardIdArg, placeOfPath, trackerPlaceOf } from './tracker-args'
import { dueWords, isOverdue } from './tracker-comment-views'
import { PROJECT_ARG } from './workstation-args'
import { trackerError } from './workstation-words'

/**
 * Комментарии карточки для модели (ADR 0236, 0237): лог работы под исходной задачей. Описание -
 * то, что поставили; всё новое модель дописывает комментарием, а то, что надо проверить к сроку
 * (ждём ответа, обещание, проверка), - открытым комментарием со сроком, а не отдельной карточкой.
 * Ответили или сделали - закрыть его с пояснением и источником.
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
  const own = call.launch?.projectPath
  const paths = ports.tracker.pathsOf(id).sort((a, b) => Number(b === own) - Number(a === own))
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
      'Add a comment to a tracker card - its log. The description is the original task and stays as it is; anything new on the card (progress, findings, a result, a change of plan) is a comment.',
      'Something to check by a date - waiting for an answer, a promise made, a check later - is an open comment (open, due), not a separate card; when it is answered or done, resolve it (tracker_resolve_comment).',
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
        text: { type: 'string', description: `Up to ${COMMENT_LIMITS.text} characters.` },
        open: {
          type: 'boolean',
          description: 'An open item still to check, not just a log entry.',
        },
        due: DUE_ARG,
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
      const open = args['open'] === true
      const due = args['due'] === undefined ? null : dueArg(args['due'])

      if (!text.trim() && paths.length === 0) throw trackerError('emptyComment')
      if (due && !open)
        throw new ArgumentError('due: only an open comment has a check date (open: true).')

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
        { kind: 'comment.create', cardId: id, text, fileIds, open, due },
        await callAuthor(ports, call),
      )

      if (!outcome.ok) {
        await ports.tracker.discardStaged(fileIds)

        throw trackerError(outcome.code, 'comment')
      }

      return {
        comment_id: outcome.created,
        card: id,
        ...(open && { status: 'open' }),
        ...(due && { due: dueWords(due) }),
        ...(staged.files.length > 0 && { files: staged.files.map((file) => file.name) }),
      }
    },
  },
  {
    name: 'tracker_update_comment',
    description:
      'Move the check date of an open comment (due), or turn a plain comment into an open item (open: true) or back (open: false). The text of the log is not rewritten: news goes into a new comment.',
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
      const open = typeof args['open'] === 'boolean' ? args['open'] : undefined
      const due = args['due'] === undefined ? undefined : dueArg(args['due'])

      if (open === undefined && due === undefined)
        throw new ArgumentError('Give open or due: there is nothing else to change.')

      return commentApply(args, call, ports, {
        kind: 'comment.update',
        id,
        ...(open !== undefined && { open }),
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
        text: { type: 'string', description: `Up to ${COMMENT_LIMITS.resolution} characters.` },
      },
      required: ['comment', 'text'],
    },
    run: (args, ports, call) =>
      commentApply(args, call, ports, {
        kind: 'comment.resolve',
        id: stringArg(args, 'comment', true),
        text: stringArg(args, 'text', true),
      }),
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
  {
    name: 'tracker_checks',
    description:
      'Open comments of a board in one call - what is waited for or promised, by date: overdue first, then by due, then those without a date. For a daily summary: no need to open every card.',
    access: 'read',
    inputSchema: { type: 'object', properties: { project: PROJECT_ARG } },
    run: async (args, ports, call) => {
      const place = trackerPlaceOf(args, call, ports)
      const board = await ports.tracker.board(place)
      const cards = board.projects.flatMap((project) =>
        project.flows.flatMap((flow) =>
          flow.groups.flatMap((group) =>
            group.tasks
              .filter((card) => card.checks.open > 0)
              .map((card) => ({ card, project: project.title, flow: flow.title })),
          ),
        ),
      )
      const checks = []

      for (const { card, project, flow } of cards) {
        for (const comment of (await ports.tracker.comments(place, card.id)) ?? []) {
          if (comment.status !== 'open') continue

          checks.push({
            comment_id: comment.id,
            ...(comment.due && { due: dueWords(comment.due) }),
            ...(comment.due && isOverdue(comment.due) && { overdue: true }),
            text: comment.text,
            card: { id: card.id, number: card.number, title: card.title, link: cardLink(card.id) },
            where: `${project} / ${flow}`,
          })
        }
      }

      return {
        project_path: board.projectPath,
        checks: checks.sort(
          (a, b) =>
            Number(Boolean(b.overdue)) - Number(Boolean(a.overdue)) ||
            Number(!a.due) - Number(!b.due) ||
            (a.due ?? '').localeCompare(b.due ?? ''),
        ),
      }
    },
  },
]
