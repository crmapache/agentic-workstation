import type { TrackerOp, TrackerBoard, TrackerSendCode, TrackerSendRequest } from '@shared/tracker'
import { TRACKER_ARCHIVE_DAYS } from '@shared/tracker'

import { stringArg, ArgumentError } from '../native-tools'
import type { NativeTool } from '../native-tools'
import type { TrackerPlace } from '../../../tracker/tracker-spaces'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { applied, checkBefore, trackerPlaceOf } from './tracker-args'
import type { Slot } from './tracker-views'
import { locate, cardsOf, dueText, slotOrder } from './tracker-views'
import {
  timeOf,
  hoursArg,
  oneOfArg,
  HOURS_ARG,
  PROJECT_ARG,
  ALONGSIDE_ARG,
  newQueueTarget,
} from './workstation-args'
import { trackerSendError } from './workstation-words'

const KINDS = ['list', 'group', 'card'] as const

type Kind = (typeof KINDS)[number]

/** Куда можно перенести запись каждого вида: остальные аргументы места - ошибка модели. */
const TARGETS: Record<Kind, readonly string[]> = {
  list: [],
  group: ['list_id'],
  card: ['group_id'],
}

const TARGET_KEYS = ['list_id', 'group_id']

const KIND_ARG = { type: 'string', enum: [...KINDS] }

/**
 * Правка переноса и место, куда встаёт запись. Не названное место - нынешнее: колонка остаётся на
 * своём листе, карточка - в своей группе.
 */
const moveOf = (
  args: Record<string, unknown>,
  kind: Kind,
  id: string,
  board: TrackerBoard,
): { op: TrackerOp; slot: Slot } => {
  const here = locate(board, id)
  const beforeId = stringArg(args, 'before_id') ?? null
  const parentOr = (key: string) => stringArg(args, key) ?? here?.parentId ?? ''

  switch (kind) {
    case 'list':
      return { op: { kind: 'list.move', id, beforeId }, slot: { kind: 'list' } }
    case 'group': {
      const listId = parentOr('list_id')

      return {
        op: { kind: 'group.move', id, listId, beforeId },
        slot: { kind: 'group', parentId: listId },
      }
    }
    case 'card': {
      const groupId = parentOr('group_id')

      return {
        op: { kind: 'card.move', id, groupId, beforeId },
        slot: { kind: 'task', parentId: groupId },
      }
    }
  }
}

/**
 * Карточки, срок которых сдвинул перенос (ADR 0289): карточка, вставшая в другой день. Модель
 * видит новый срок, а не узнаёт его следующим чтением.
 */
const redatedOf = (before: TrackerBoard, after: TrackerBoard) => {
  const was = new Map(cardsOf(before).map((card) => [card.id, card.due && dueText(card.due)]))

  return cardsOf(after).flatMap((card) => {
    const due = card.due && dueText(card.due)

    return was.has(card.id) && was.get(card.id) !== due ? [{ id: card.id, due: due ?? '' }] : []
  })
}

/**
 * Карточки группы, которые не пошли запуском, и почему: без сценария - пометкой, мимо которой
 * очередь пройдёт (или уже стояла пометкой в этой очереди); сделанные, уже стоящие в очереди и
 * ждущие то, что очередь не сделает раньше них (ADR 0230), не пошли вовсе.
 */
const skippedOf = (
  board: TrackerBoard,
  groupId: string,
  outcome: { sent: readonly string[]; placeholders: readonly string[] },
) =>
  cardsOf(board)
    .filter(
      (card) => locate(board, card.id)?.parentId === groupId && !outcome.sent.includes(card.id),
    )
    .map((card) => ({
      id: card.id,
      why: outcome.placeholders.includes(card.id)
        ? 'no scenario: in the queue as a placeholder the queue passes'
        : card.done
          ? 'done'
          : card.run?.state === 'waiting' || card.run?.state === 'running'
            ? 'already in a queue'
            : card.blocked
              ? 'waits for cards the queue will not do before it, for its obstacles, or every subtask left waits - send it once they are done'
              : !card.scenario
                ? 'no scenario: already a placeholder in this queue'
                : 'not sent',
    }))

/**
 * Отказ отправки словами: на какой карточке встала и что успело уйти. Очередь проверяет все
 * карточки до первой, но постановка может отказать и посреди (очередь занята, worktree не встал).
 */
const sendRefusal = async (
  ports: WorkstationPorts,
  place: TrackerPlace,
  before: TrackerBoard,
  refusal: { code: TrackerSendCode; cardId: string | null },
) => {
  const was = new Map(cardsOf(before).map((card) => [card.id, card.run?.itemId]))
  const sentNow = cardsOf(await ports.tracker.board(place)).filter(
    (card) => card.run && card.run.itemId !== was.get(card.id),
  )
  const card = cardsOf(before).find((one) => one.id === refusal.cardId)
  const words = trackerSendError(refusal.code, card && `Card ${card.id} "${card.title}"`).message
  const tail = sentNow[0]?.run
    ? ` Sent before it, they stay in queue ${sentNow[0].run.queueId}: ${sentNow.map((one) => one.id).join(', ')}.`
    : ' Nothing was sent.'

  return new ArgumentError(words + tail)
}

/** Перенос, удаление и возврат из архива; отправка карточек в очередь сценариев. */
export const TRACKER_MOVE_TOOLS: NativeTool<WorkstationPorts>[] = [
  {
    name: 'tracker_move',
    description: [
      'Move a list, a group (a column of a kanban list) or a card; before_id puts it before that sibling, without it - last.',
      'A column can go to another kanban list (list_id), a card to another group (group_id: a column, a day of a weekly list or the weekly list itself - then its due is its day). Without a target it stays where it is and only changes order. Cards waiting for a moved card keep their places. Whatever before_id says, a group shows the cards that can be taken now first, then the blocked ones, then the done ones.',
      'A card moved to another day takes along its due and the days of its subtasks left that were on the old day or are earlier than the new one (times stay); a later due stays; due_moved lists the cards whose due changed. A card moved into a done column is done (not while it has subtasks left), moved out of it - open again.',
    ].join(' '),
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ARG,
        kind: KIND_ARG,
        id: { type: 'string' },
        before_id: { type: 'string' },
        list_id: { type: 'string', description: 'Group: the kanban list to go to.' },
        group_id: { type: 'string', description: 'Card: goes to this group.' },
      },
      required: ['kind', 'id'],
    },
    run: async (args, ports, call) => {
      const kind = oneOfArg(args, 'kind', KINDS)
      const id = stringArg(args, 'id', true)
      const stray = TARGET_KEYS.filter(
        (key) => args[key] !== undefined && !TARGETS[kind].includes(key),
      )

      if (stray.length > 0)
        throw new ArgumentError(`${stray.join(', ')}: not a place for a ${kind}.`)

      const place = trackerPlaceOf(args, call, ports)
      const board = await ports.tracker.board(place)
      const { op, slot } = moveOf(args, kind, id, board)

      checkBefore(board, 'beforeId' in op ? op.beforeId : null, slot, id)

      const outcome = await applied(ports, place, op)
      const redated = redatedOf(board, outcome.board)

      return {
        moved: id,
        order: slotOrder(outcome.board, slot),
        ...(redated.length > 0 && { due_moved: redated }),
      }
    },
  },
  {
    name: 'tracker_delete',
    description: `Delete from the board. A list goes to the archive: restorable with tracker_restore_list for ${TRACKER_ARCHIVE_DAYS} days, then deleted for good. A group (a column of a kanban list) or a card is deleted at once with everything in it and you cannot bring it back - mark finished cards done instead. Cards that waited for a deleted card stop waiting for it.`,
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: { project: PROJECT_ARG, kind: KIND_ARG, id: { type: 'string' } },
      required: ['kind', 'id'],
    },
    run: async (args, ports, call) => {
      const kind = oneOfArg(args, 'kind', KINDS)
      const id = stringArg(args, 'id', true)
      const place = trackerPlaceOf(args, call, ports)

      if (kind !== 'list') {
        const outcome = await applied(ports, place, { kind: `${kind}.delete`, id })

        return { deleted: outcome.removed }
      }

      const outcome = await applied(ports, place, { kind: 'list.archive', id })
      const archived = outcome.board.archived.find((one) => one.id === id)

      return {
        archived: id,
        purge_at: archived ? timeOf(archived.purgeAt) : '',
        note: 'Restorable with tracker_restore_list until purge_at.',
      }
    },
  },
  {
    name: 'tracker_restore_list',
    description: 'Bring an archived list back from the archive, as the last tab.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: { project: PROJECT_ARG, id: { type: 'string' } },
      required: ['id'],
    },
    run: async (args, ports, call) => {
      const id = stringArg(args, 'id', true)
      const outcome = await applied(ports, trackerPlaceOf(args, call, ports), {
        kind: 'list.restore',
        id,
      })

      return { restored: id, title: outcome.board.lists.find((one) => one.id === id)?.title }
    },
  },
  {
    name: 'tracker_send_to_queue',
    description: [
      'Send cards to a scenario queue: a whole group (group_id - a column or a day of a weekly list: its tasks top-down, a card it waits for going before it; a card without a scenario goes in as a placeholder at its place, which the queue passes without running; cards done, already waiting or running in a queue, or waiting for cards the queue will not do before them (not done and not sent ahead of them with a scenario) stay out; a group with no card to run is refused) or one card (card_id, it needs a scenario and nothing to wait for, unless that is already in the same queue).',
      'Each card runs its scenario with the card text; a card whose queue item is done gets marked done (a repeating card moves to its next due instead), unless it has subtasks left - then it stays open.',
      'Into a new queue named after the group (worktree and working hours optional) or the end of an existing one (queue_id from list_queues). A new queue without a worktree waits its turn while another queue works in the project folder and starts by itself when the folder is free. All cards are checked before the first one goes.',
    ].join(' '),
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ARG,
        group_id: { type: 'string' },
        card_id: { type: 'string' },
        queue_id: { type: 'string', description: 'Add to the end of this queue.' },
        worktree: {
          type: 'boolean',
          description: 'New queue only: work in its own git worktree. Default false.',
        },
        hours: { ...HOURS_ARG, description: `New queue only. ${HOURS_ARG.description}` },
        alongside: ALONGSIDE_ARG,
      },
    },
    run: async (args, ports, call) => {
      const groupId = stringArg(args, 'group_id')

      if (Boolean(groupId) === Boolean(stringArg(args, 'card_id')))
        throw new ArgumentError('Give group_id or card_id - one of them.')

      const queueId = stringArg(args, 'queue_id')
      const request: TrackerSendRequest = {
        source: groupId
          ? { kind: 'group', groupId }
          : { kind: 'card', cardId: stringArg(args, 'card_id', true) },
        target: queueId ? { kind: 'queue', queueId } : newQueueTarget(args),
        hours: queueId ? null : hoursArg(args, 'hours'),
      }
      const place = trackerPlaceOf(args, call, ports)
      const before = await ports.tracker.board(place)
      const outcome = await ports.tracker.send(place, request)

      if (!outcome.ok) throw await sendRefusal(ports, place, before, outcome)

      const skipped = groupId ? skippedOf(before, groupId, outcome) : []

      return {
        queue_id: outcome.queueId,
        sent: outcome.sent,
        ...(skipped.length > 0 && { skipped }),
      }
    },
  },
]
