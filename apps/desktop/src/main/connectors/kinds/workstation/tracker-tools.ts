import { isRecord } from '@shared/records'
import type { TrackerBoard, TrackerColumnDraft } from '@shared/tracker'
import { BOARD_COLUMNS, TRACKER_TEMPLATES } from '@shared/tracker'
import { mondayOf } from '@shared/tracker-days'
import { groupIdOf } from '@shared/tracker-link'
import { dateOfDay, todayNumber } from '@shared/tracker-repeat'

import { stringArg, ArgumentError } from '../native-tools'
import type { NativeCall, NativeTool } from '../native-tools'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import {
  noMove,
  present,
  textArg,
  cardIdArg,
  pathsWith,
  savedView,
  placeOfPath,
  trackerPlaceOf,
} from './tracker-args'
import { TRACKER_CARD_TOOLS } from './tracker-card-tools'
import { TRACKER_COMMENT_TOOLS } from './tracker-comment-tools'
import { logView } from './tracker-comment-views'
import { TRACKER_MOVE_TOOLS } from './tracker-move-tools'
import { TRACKER_SUBTASK_TOOLS } from './tracker-subtask-tools'
import { boardView, cardPlaceView, groupPlaceView } from './tracker-views'
import { oneOfArg, PROJECT_ARG } from './workstation-args'
import { trackerError } from './workstation-words'

const idArg = (what: string) => ({
  type: 'string',
  description: `The ${what} to change (give only what changes). Without it a new one is made.`,
})

/** Колонки нового канбана: названия слева направо, сделанная - отметкой. */
const columnsArg = (args: Record<string, unknown>): TrackerColumnDraft[] | undefined => {
  const value = args['columns']

  if (value === undefined) return undefined
  if (!Array.isArray(value))
    throw new ArgumentError('"columns" is a list of titles or { title, done }')

  return value.map((one: unknown): TrackerColumnDraft => {
    if (typeof one === 'string') return { title: one }
    if (!isRecord(one) || typeof one['title'] !== 'string')
      throw new ArgumentError('Each of "columns" is a title or { title, done }')

    return { title: one['title'], done: one['done'] === true }
  })
}

const doneArg = (args: Record<string, unknown>): boolean | undefined => {
  const value = args['done']

  if (value === undefined || typeof value === 'boolean') return value

  throw new ArgumentError('"done" must be true or false')
}

/** Понедельник этой недели по часам машины: раньше него доска показывает только несделанное. */
const thisMonday = () => mondayOf(dateOfDay(todayNumber(Date.now())))

/**
 * Запись по ссылке из чата (карточка - ADR 0113, группа - ADR 0230) на досках, которые видит
 * разговор: сначала своего проекта. Без проекта в аргументах - только доски, где запись правда
 * лежит: board завёл бы доску каждому проекту, где её ищут. null - нигде нет.
 */
const foundOn = async <T>(
  args: Record<string, unknown>,
  call: NativeCall,
  ports: WorkstationPorts,
  id: string,
  view: (board: TrackerBoard, id: string) => T | null,
): Promise<T | null> => {
  const places =
    args['project'] === undefined
      ? pathsWith(id, call, ports).map((path) => placeOfPath(path, ports))
      : [trackerPlaceOf(args, call, ports)]

  for (const place of places) {
    const found = view(await ports.tracker.board(place), id)

    if (found) return found
  }

  return null
}

/**
 * Трекер задач (ADR 0101, 0289): доска проекта IDE и её правка - листы, колонки канбана, карточки,
 * перенос, удаление и отправка карточек в очередь сценариев.
 */
export const TRACKER_TOOLS: NativeTool<WorkstationPorts>[] = [
  {
    name: 'tracker_board',
    description: [
      'The task tracker of a project: lists (tabs of the board), each with its template. A weekly list (template week) is a row per week and a column per day: a card stands on the nearest day of its subtasks left, or on its due (day shows it when it is not the due); moving it to a day changes what put it there; cards without a day stand under "No date". A kanban list (template board) has columns the user names (To do, In progress, Done), and cards are moved between them.',
      'groups are the columns: of a kanban list left to right, of a weekly list the days that have cards (day is the date). A group holds tasks (cards, top-down: ones that can be taken now, then blocked ones, then done ones, the latest first). A column with done_column: true and done: true of a card are the same thing: a card moved there is done, a card marked done goes there itself and comes back when reopened.',
      'A card holds its steps as subtasks: here - how many are done, the nearest day and what they wait for; the subtasks themselves are in tracker_card and tracker_group.',
      'A task may wait for other tasks of the board, from any list (waits_for), and for what stops all of it, in words (obstacles: access, a release): until all of them are done - or while every subtask left waits - it is blocked: it cannot be marked done, in progress or sent to a queue.',
      'Laying out work: one task - one card, its steps - its subtasks, also a step for another day, one that waits for an answer or a later check that the task worked. A job for a day goes to the weekly list with its due, other work to the first column of the kanban list it belongs to. A task that can start only after other tasks are done waits for them.',
      "Lists are the user's: put cards into the ones that fit. If none fits, suggest a new one and make it only after the user agrees.",
      'A card may be bound to a scenario: sent to a queue (tracker_send_to_queue) it runs that scenario with the card text and is marked done when its queue item is done (a repeating card moves to its next due instead - do not mark it done again).',
      'Without history past weeks show only what is not done and a done column its latest cards; hidden_done says how many done cards are left out, history: true shows them all.',
      'Ids here are what the other tracker_* tools take; number is the card number the user sees before its title (#412), one count across all projects. Empty fields are left out; priority 1 is most urgent, 4 none; in_progress and done show only when true; due is local time; run is the queue item of the card on this computer.',
      'locked: run - the scenario of the card is queued or running, locked: done - it has done the card; a locked card takes only title, subtitle, description, in_progress, done and its subtasks. A new text of a card still waiting in its queue reaches its run.',
    ].join(' '),
    access: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ARG,
        list_id: { type: 'string', description: 'Only this list.' },
        history: {
          type: 'boolean',
          description: 'Also the done cards of past weeks and all of a done column. Default false.',
        },
      },
    },
    run: async (args, ports, call) => {
      const board = await ports.tracker.board(trackerPlaceOf(args, call, ports))
      const only = stringArg(args, 'list_id')

      if (only && ![...board.lists, ...board.archived].some((one) => one.id === only))
        throw trackerError('notFound', 'list_id')

      return boardView(board, only, args['history'] === true ? null : thisMonday())
    },
  },
  {
    name: 'tracker_card',
    description: [
      'One tracker card by its link aw://tracker/card/<id>, its id or its number (#412 - the user sees it before the card title and names cards by it): the user puts such links and numbers into the chat to point at a card (to implement it, to discuss it). Implemented it - close it yourself once the work is done and checked: tracker_save_card, done: true.',
      'Gives the card (with its subtasks and their ids, the cards it waits for and waited_by - the cards waiting for it), its link, where it lies (project_path, list and group - a column or a day) and its comments - the log of the work after the description, oldest first, with paths of attached files on this computer: open_comments (items still to check, each with its due) always in full, then the latest of the rest, comment_total and earlier_comments.',
      'The card is looked for on every board this conversation may see, its own project first; project narrows it to one board.',
      'tracker_save_card and tracker_comment take the same link or number and find the board themselves; the other tracker_* tools take its id, and its project_path as project.',
    ].join(' '),
    access: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        card: {
          type: 'string',
          description: 'The link aw://tracker/card/<id>, the card id or its number (#412 or 412).',
        },
        project: PROJECT_ARG,
      },
      required: ['card'],
    },
    run: async (args, ports, call) => {
      // Номер - один счёт на все проекты (ADR 0229): по нему находится id, дальше - как по ссылке.
      const id = cardIdArg(stringArg(args, 'card', true), ports)
      const view = await foundOn(args, call, ports, id, cardPlaceView)

      if (view) {
        const place = placeOfPath(view.project_path, ports)
        const comments = (await ports.tracker.comments(place, id)) ?? []

        // Лог - после карточки (ADR 0236): открытые пункты целиком, из остальных - последние (ADR 0237).
        // Пустой не пишется, как всё пустое в видах доски.
        return comments.length > 0 ? { ...view, ...(await logView(ports, place, comments)) } : view
      }

      throw new ArgumentError(
        'card: no such card on the boards this conversation may see - it was deleted, or its project is closed to this conversation.',
      )
    },
  },
  {
    name: 'tracker_group',
    description: [
      'One tracker group by its link aw://tracker/group/<id> or its id: the user drags the header of a column or a day into the chat to point at all of its tasks at once, not one of them.',
      'Gives the group, its tasks in board order (each with its subtasks, its link, the cards it waits for and whether it is blocked) and where it lies: project_path and list.',
      'The group is looked for on every board this conversation may see, its own project first; project narrows it to one board.',
    ].join(' '),
    access: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        group: { type: 'string', description: 'The link aw://tracker/group/<id> or the group id.' },
        project: PROJECT_ARG,
      },
      required: ['group'],
    },
    run: async (args, ports, call) => {
      const id = groupIdOf(stringArg(args, 'group', true))
      const view = await foundOn(args, call, ports, id, groupPlaceView)

      if (view) return view

      throw new ArgumentError(
        'group: no such group on the boards this conversation may see - it was deleted, or its project is closed to this conversation.',
      )
    },
  },
  {
    name: 'tracker_save_list',
    description: [
      'Create a list (a tab of the board; a new one goes last) or change its title or description. The template is chosen once, when the list is made: week - weeks with a column per day, board - kanban columns.',
      'Make a new one only when the user asks for it or agrees to it: put work into the lists there are.',
    ].join(' '),
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ARG,
        id: idArg('list'),
        title: { type: 'string' },
        description: { type: 'string' },
        template: {
          type: 'string',
          enum: [...TRACKER_TEMPLATES],
          description: 'New list only.',
        },
        columns: {
          type: 'array',
          description: `New kanban list only: its columns left to right; done: true marks the one for done cards. Default: ${BOARD_COLUMNS.map((one) => one.title).join(', ')}.`,
          items: {
            type: 'object',
            properties: { title: { type: 'string' }, done: { type: 'boolean' } },
            required: ['title'],
          },
        },
      },
    },
    run: (args, ports, call) => {
      const id = stringArg(args, 'id')
      const title = textArg(args, 'title')
      const description = textArg(args, 'description')

      if (id) {
        if (args['template'] !== undefined || args['columns'] !== undefined)
          throw new ArgumentError(
            'template and columns are for a new list: the template does not change, columns are changed with tracker_save_group.',
          )

        return savedView(args, call, ports, {
          kind: 'list.update',
          id,
          ...present({ title, description }),
        })
      }

      const columns = columnsArg(args)

      return savedView(args, call, ports, {
        kind: 'list.create',
        title: title ?? '',
        description: description ?? '',
        template: oneOfArg(args, 'template', TRACKER_TEMPLATES),
        ...(columns && { columns }),
      })
    },
  },
  {
    name: 'tracker_save_group',
    description: [
      'Create a column of a kanban list (list_id; a new one goes last) or change its title, subtitle or done.',
      'done: true makes it the column of done cards: a card moved into it is done, a card marked done goes there itself. A list has one such column: the one before it becomes an ordinary one.',
      'A weekly list has no columns to make: its days are always there.',
    ].join(' '),
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ARG,
        id: idArg('column'),
        list_id: { type: 'string', description: 'New column only: the kanban list it goes to.' },
        title: { type: 'string' },
        subtitle: { type: 'string' },
        done: { type: 'boolean', description: 'The column of done cards.' },
      },
    },
    run: (args, ports, call) => {
      const id = stringArg(args, 'id')
      const text = present({
        title: textArg(args, 'title'),
        subtitle: textArg(args, 'subtitle'),
        done: doneArg(args),
      })

      if (id) {
        noMove(args, ['list_id'])

        return savedView(args, call, ports, { kind: 'group.update', id, ...text })
      }

      return savedView(args, call, ports, {
        kind: 'group.create',
        listId: stringArg(args, 'list_id', true),
        ...text,
        // Пустой заголовок отклоняет правка трекера - словами badTitle, а не «нужна строка».
        title: text.title ?? '',
      })
    },
  },
  ...TRACKER_CARD_TOOLS,
  ...TRACKER_SUBTASK_TOOLS,
  ...TRACKER_COMMENT_TOOLS,
  ...TRACKER_MOVE_TOOLS,
]
