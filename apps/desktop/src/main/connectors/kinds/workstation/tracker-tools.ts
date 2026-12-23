import type { TrackerOp, TrackerBoard } from '@shared/tracker'
import { groupIdOf } from '@shared/tracker-link'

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
import { boardView, cardPlaceView, groupPlaceView } from './tracker-views'
import { PROJECT_ARG } from './workstation-args'
import { trackerError } from './workstation-words'

const idArg = (what: string) => ({
  type: 'string',
  description: `The ${what} to change (give only what changes). Without it a new one is made.`,
})

/** День группы (ADR 0181): только у группы, пустая строка - снять. */
const DAY_ARG = {
  type: 'string',
  description:
    'Group only: YYYY-MM-DD when the group stands for one day (a flow of a week with a column per day). Cards moved into it get that day as their due. Empty string - not a day.',
}

/** Поток или группа: оба - заголовок и подзаголовок под родителем; новый встаёт в его конец. */
const branchTool = (
  kind: 'flow' | 'group',
  parentKey: 'tracker_project_id' | 'flow_id',
  description: string,
): NativeTool<WorkstationPorts> => ({
  name: `tracker_save_${kind}`,
  description,
  access: 'write',
  inputSchema: {
    type: 'object',
    properties: {
      project: PROJECT_ARG,
      id: idArg(kind),
      [parentKey]: { type: 'string', description: `New ${kind} only: where it goes (at the end).` },
      title: { type: 'string' },
      subtitle: { type: 'string' },
      ...(kind === 'group' && { day: DAY_ARG }),
    },
  },
  run: (args, ports, call) => {
    const id = stringArg(args, 'id')
    const text = present({
      title: textArg(args, 'title'),
      subtitle: textArg(args, 'subtitle'),
      ...(kind === 'group' && { day: textArg(args, 'day') }),
    })

    if (id) {
      noMove(args, [parentKey])

      return savedView(args, call, ports, { kind: `${kind}.update`, id, ...text })
    }

    const parent = stringArg(args, parentKey, true)
    // Пустой заголовок отклоняет правка трекера - словами badTitle, а не «нужна строка».
    const title = textArg(args, 'title') ?? ''
    const op: TrackerOp =
      kind === 'flow'
        ? { kind: 'flow.create', projectId: parent, ...text, title }
        : { kind: 'group.create', flowId: parent, ...text, title }

    return savedView(args, call, ports, op)
  },
})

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
 * Трекер задач (ADR 0101): доска проекта IDE и её правка - проекты трекера, потоки, группы,
 * карточки, перенос, удаление и отправка карточек в очередь сценариев.
 */
export const TRACKER_TOOLS: NativeTool<WorkstationPorts>[] = [
  {
    name: 'tracker_board',
    description: [
      'The task tracker of a project: tracker projects (tabs) hold flows; a flow holds groups (columns left to right in work order: the leftmost is done first, a new group goes last, on the right); a group holds tasks (cards, top-down). A task may wait for other tasks of the board, from any group or flow (waits_for), and for things that are not cards, in words (obstacles: a reply, a release, access): until all of them are done it is blocked - it cannot be marked done, in progress or sent to a queue.',
      'Laying out work: the steps of one piece of work are tasks of one group, in order - a new sequence gets its own group in the flow it belongs to. A task that can start only after others are done waits for them - like checking later, once new data comes in, that a task really worked (give it a due if the time is known).',
      "Tracker projects and flows are the user's: put cards into the ones that fit. If no flow fits, suggest a new one and make it only after the user agrees; suggest a new tracker project only for a very weighty reason - the user makes those.",
      'A card may be bound to a scenario: sent to a queue (tracker_send_to_queue) it runs that scenario with the card text and is marked done when its queue item is done (a repeating card moves to its next due instead - do not mark it done again).',
      'A group with a day stands for that day (a flow of a week with a column per day): a card moved into it from another group gets that day as its due (its time stays), and the tasks waiting for it stay where they are. Give the day to every group you make for one day.',
      'Ids here are what the other tracker_* tools take; number is the card number the user sees before its title (#412), one count across all projects. Empty fields are left out; priority 1 is most urgent, 4 none; in_progress and done show only when true; due is local time; run is the queue item of the card on this computer.',
      'locked: run - the scenario of the card is queued or running, locked: done - it has done the card; a locked card takes only title, subtitle, description, in_progress and done. A new text of a card still waiting in its queue reaches its run.',
    ].join(' '),
    access: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ARG,
        tracker_project_id: { type: 'string', description: 'Only this tracker project.' },
      },
    },
    run: async (args, ports, call) => {
      const board = await ports.tracker.board(trackerPlaceOf(args, call, ports))
      const only = stringArg(args, 'tracker_project_id')

      if (only && ![...board.projects, ...board.archived].some((one) => one.id === only))
        throw trackerError('notFound', 'tracker_project_id')

      return boardView(board, only)
    },
  },
  {
    name: 'tracker_card',
    description: [
      'One tracker card by its link aw://tracker/card/<id>, its id or its number (#412 - the user sees it before the card title and names cards by it): the user puts such links and numbers into the chat to point at a card (to implement it, to discuss it). Implemented it - close it yourself once the work is done and checked: tracker_save_card, done: true.',
      'Gives the card (with the cards it waits for and waited_by - the cards waiting for it), its link, where it lies (project_path, tracker project, flow and group) and its comments - the log of the work after the description, oldest first, with paths of attached files on this computer: open_comments (items still to check, each with its due) always in full, then the latest of the rest, comment_total and earlier_comments.',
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
      'One tracker group by its link aw://tracker/group/<id> or its id: the user drags a group header into the chat to point at all of its tasks at once - the whole column, not one task of it.',
      'Gives the group, its tasks in board order (each with its link, the cards it waits for and whether it is blocked) and where it lies: project_path, tracker project and flow.',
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
    name: 'tracker_save_project',
    description: [
      'Create a tracker project (a tab of the board; a new one goes last) or change its title or description.',
      'Make a new one only when the user asks for it or agrees to it: the user makes tracker projects, so suggest one only for a very weighty reason, and put work into the existing ones.',
    ].join(' '),
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ARG,
        id: idArg('tracker project'),
        title: { type: 'string' },
        description: { type: 'string' },
      },
    },
    run: (args, ports, call) => {
      const id = stringArg(args, 'id')
      const description = textArg(args, 'description')
      const op: TrackerOp = id
        ? { kind: 'project.update', id, ...present({ title: textArg(args, 'title'), description }) }
        : {
            kind: 'project.create',
            title: textArg(args, 'title') ?? '',
            description: description ?? '',
          }

      return savedView(args, call, ports, op)
    },
  },
  branchTool(
    'flow',
    'tracker_project_id',
    [
      'Create a flow (a row of groups inside a tracker project) or change its title or subtitle.',
      'Make a new one only when the user asks for it or agrees to your suggestion: put work into the flow that fits, and if none does, suggest one first.',
    ].join(' '),
  ),
  branchTool(
    'group',
    'flow_id',
    [
      'Create a group (a column of tasks inside a flow; groups go left to right in work order, the first to do on the left; a new one goes last) or change its title, subtitle or day.',
      'A group is one piece of work, its tasks are the steps in order: a new sequence of steps gets its own group without asking.',
    ].join(' '),
  ),
  ...TRACKER_CARD_TOOLS,
  ...TRACKER_COMMENT_TOOLS,
  ...TRACKER_MOVE_TOOLS,
]
