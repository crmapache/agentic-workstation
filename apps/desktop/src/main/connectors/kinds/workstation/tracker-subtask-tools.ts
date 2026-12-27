import type { TrackerOp, TrackerCard, TrackerBoard } from '@shared/tracker'
import type { TrackerSubtaskDraft } from '@shared/tracker-subtasks'
import { SUBTASK_LIMITS } from '@shared/tracker-subtasks'

import { stringArg, ArgumentError } from '../native-tools'
import type { NativeCall, NativeTool } from '../native-tools'
import { TrackerError } from '../../../tracker/tracker-fields'
import type { TrackerPlace } from '../../../tracker/tracker-spaces'
import { subtaskFieldsOf } from '../../../tracker/tracker-subtasks'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { callAuthor } from './call-author'
import { applied, textArg, cardIdArg, cardBoardOf } from './tracker-args'
import { CARD_STYLE, checkCardStyle, checkSubtaskStyle } from './tracker-card-style'
import {
  listArg,
  newSubtaskArg,
  subtaskChangeArg,
  SUBTASK_FIELDS_SCHEMA,
} from './tracker-subtask-args'
import { subtaskList } from './tracker-subtask-views'
import { cardsOf, dueText, cardPlaceView } from './tracker-views'
import { PROJECT_ARG } from './workstation-args'
import { trackerError } from './workstation-words'

/**
 * Подзадачи карточки инструментами (ADR 0296): правка по одной, а не списком целиком - несколько
 * агентов и человек правят одну карточку сразу, и никто никого не затирает.
 */

const CARD_ARG = {
  type: 'string',
  description: 'The card: link aw://tracker/card/<id>, id or number (#412).',
}

/** Правка вместе с тем, какой аргумент её дал: отказ посреди пачки называет его. */
type Step = { op: TrackerOp; where: string }

/** Поля проверяются той же проверкой, что у правки, - до первой записи. */
const checked = (fields: Partial<TrackerSubtaskDraft>, where: string) => {
  checkSubtaskStyle(fields, where)

  try {
    subtaskFieldsOf(fields)
  } catch (error) {
    if (error instanceof TrackerError) throw trackerError(error.code, where)

    throw error
  }
}

/** Подзадачи этой карточки: чужой id - отказ до первой записи, а не правка соседней. */
const assertOwn = (card: TrackerCard, ids: readonly string[]) => {
  const stray = ids.filter((id) => !card.subtasks.some((one) => one.id === id))

  if (stray.length > 0)
    throw new ArgumentError(
      `Not subtasks of this card: ${stray.join(', ')}. Its subtasks: ${card.subtasks.map((one) => `${one.id} "${one.text}"`).join('; ') || 'none'}.`,
    )
}

/** Шаги вызова по порядку: сначала правки готовых, потом удаление, потом новые. */
const stepsOf = (args: Record<string, unknown>, card: TrackerCard): Step[] => {
  const changes = listArg(args, 'change').map((one, index) => ({
    ...subtaskChangeArg(one, `change[${index}]`),
    where: `change[${index}]`,
  }))
  const removed = listArg(args, 'remove').map((id, index) => {
    if (typeof id !== 'string') throw new ArgumentError(`remove[${index}] is the id of a subtask`)

    return { id, where: `remove[${index}]` }
  })
  const added = listArg(args, 'add').map((one, index) => newSubtaskArg(one, `add[${index}]`))
  const before = stringArg(args, 'add_before') ?? null
  const gone = new Set(removed.map((one) => one.id))
  // Новые встают на место убранной: перед первой за ней, которая остаётся.
  const place = before
    ? (card.subtasks
        .slice(card.subtasks.findIndex((one) => one.id === before))
        .find((one) => !gone.has(one.id))?.id ?? null)
    : null

  if (changes.length + removed.length + added.length === 0)
    throw new ArgumentError('Give add, change or remove: there is nothing to do.')

  changes.forEach(({ fields, where }) => checked(fields, where))
  added.forEach((fields, index) => checked(fields, `add[${index}]`))
  assertOwn(card, [
    ...changes.map((one) => one.id),
    ...removed.map((one) => one.id),
    ...(before ? [before] : []),
    ...changes.flatMap((one) => (one.beforeId ? [one.beforeId] : [])),
  ])

  if (card.subtasks.length - removed.length + added.length > SUBTASK_LIMITS.count)
    throw trackerError('badSubtask', 'add')

  return [
    ...changes.flatMap(({ id, fields, beforeId, where }): Step[] => [
      ...(Object.keys(fields).length > 0
        ? [{ op: { kind: 'subtask.update' as const, id, fields }, where }]
        : []),
      ...(beforeId === undefined
        ? []
        : [{ op: { kind: 'subtask.move' as const, id, beforeId }, where }]),
    ]),
    ...removed.map(({ id, where }) => ({ op: { kind: 'subtask.delete' as const, id }, where })),
    ...(added.length > 0
      ? [
          {
            op: {
              kind: 'subtask.create' as const,
              cardId: card.id,
              beforeId: place,
              items: added,
            },
            where: 'add',
          },
        ]
      : []),
  ]
}

/** Карточка на доске, где она лежит; нет - отказ словами. */
const cardOn = (board: TrackerBoard, id: string): TrackerCard => {
  const card = cardsOf(board).find((one) => one.id === id)

  if (!card) throw trackerError('notFound', 'card')

  return card
}

/** Подзадача на доске по id; нет - undefined. */
const subtaskOn = (board: TrackerBoard, id: string) =>
  cardsOf(board)
    .flatMap((card) => card.subtasks)
    .find((one) => one.id === id)

/** Чем кончилось: карточка коротко, все её подзадачи и новые отдельно. */
const outcomeView = (before: TrackerCard, after: TrackerCard) => {
  const known = new Set(before.subtasks.map((one) => one.id))
  const added = after.subtasks.filter((one) => !known.has(one.id)).map((one) => one.id)
  const isOver = after.subtasks.length > 0 && after.subtasks.every((one) => one.done)

  return {
    card: after.id,
    ...(after.number !== null && { number: after.number }),
    title: after.title,
    ...(after.done && { done: true }),
    ...(after.due && { due: dueText(after.due) }),
    ...(after.day && after.day.date !== after.due?.date && { day: after.day.date }),
    ...(after.blocked && { blocked: true }),
    ...subtaskList(after.subtasks),
    ...(added.length > 0 && { added }),
    ...(before.done && !after.done && { note: 'The card is open again: it has a subtask left.' }),
    ...(isOver &&
      !after.done && {
        note: 'All subtasks are done. If the card is done too, close it: tracker_save_card, done: true.',
      }),
  }
}

/** Доска карточки и сама карточка по ссылке, номеру или id. */
const found = async (
  args: Record<string, unknown>,
  key: string,
  call: NativeCall,
  ports: WorkstationPorts,
): Promise<{ place: TrackerPlace; card: TrackerCard }> => {
  const id = cardIdArg(stringArg(args, key, true), ports, key)
  const place = cardBoardOf(args, call, ports, id)

  return { place, card: cardOn(await ports.tracker.board(place), id) }
}

export const TRACKER_SUBTASK_TOOLS: NativeTool<WorkstationPorts>[] = [
  {
    name: 'tracker_subtasks',
    description: [
      'Change the subtasks of a card one by one: add, mark done or not done, rename, reorder, remove, set the day and what a step waits for. Send only what changes, never the whole list: other agents and the user change the same card at the same time.',
      'Subtasks are the steps of one task inside its card. A step with another day or waiting for someone stays a subtask: give it due and waits_for (then due is the day to check). A separate result with its own description, priority or scenario is a card.',
      'Mark each one done as soon as it is done and checked, not all at the end. An answer came - empty waits_for, and the step can be done; the source of the answer goes to a comment.',
      'The card is blocked only when every subtask left waits. On a weekly list it stands on the nearest day of its subtasks left (one without a day goes by the due of the card); a change of a subtask does not change the due of the card itself. A card with subtasks left does not close, and a new or reopened subtask opens a done card again.',
      'Works on a card locked by its scenario too. Returns all subtasks of the card with their ids.',
    ].join(' '),
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        card: CARD_ARG,
        project: PROJECT_ARG,
        add: {
          type: 'array',
          description: `New subtasks in order, last unless add_before is given; a card takes up to ${SUBTASK_LIMITS.count}.`,
          items: { type: 'object', properties: SUBTASK_FIELDS_SCHEMA, required: ['text'] },
        },
        add_before: { type: 'string', description: 'Put the new ones before this subtask (id).' },
        change: {
          type: 'array',
          description: 'Existing subtasks by id, only what changes in each.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'The subtask id from tracker_card.' },
              ...SUBTASK_FIELDS_SCHEMA,
              before_id: {
                type: 'string',
                description: 'Move it before this subtask; empty - to the end.',
              },
            },
            required: ['id'],
          },
        },
        remove: { type: 'array', items: { type: 'string' }, description: 'Ids to delete.' },
      },
      required: ['card'],
    },
    run: async (args, ports, call) => {
      const { place, card } = await found(args, 'card', call, ports)
      const steps = stepsOf(args, card)
      let done = 0

      for (const { op, where } of steps) {
        try {
          await applied(ports, place, op, where)
        } catch (error) {
          if (error instanceof ArgumentError && done > 0)
            throw new ArgumentError(
              `${error.message} The steps before it are done (${done} of ${steps.length}): read the card again.`,
            )

          throw error
        }

        done += 1
      }

      return outcomeView(card, cardOn(await ports.tracker.board(place), card.id))
    },
  },
  {
    name: 'tracker_convert',
    description: [
      'Turn a subtask into a card (subtask) or a card into a subtask of another card of the same board (card and into_card).',
      'subtask: it becomes a card right after its own one - its text the title (or give another), its day the due, what it waits for an obstacle - and leaves the list. The new card needs its own description.',
      'card: its title becomes the text (or give a shorter text), its due the day, what it waits for waits_for; its own subtasks follow it, its description and comments move to the log of into_card, and cards that waited for it wait for into_card. The card itself is deleted. A card with a repeat, with a scenario that has not run or in a queue does not go.',
    ].join(' '),
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ARG,
        subtask: { type: 'string', description: 'The subtask id to turn into a card.' },
        title: {
          type: 'string',
          description: `With subtask: the title of the new card, up to ${CARD_STYLE.title} characters. Default: the text of the subtask.`,
        },
        description: {
          type: 'string',
          description:
            'With subtask: the description of the new card, as in tracker_save_card - what the task is and why, "Done when: ...", then --- and details.',
        },
        card: { ...CARD_ARG, description: 'The card to turn into a subtask: link, id or number.' },
        into_card: { ...CARD_ARG, description: 'The card it goes into: link, id or number.' },
        text: {
          type: 'string',
          description: `With card: the text of the subtask, up to ${CARD_STYLE.subtask} characters. Default: the title of the card.`,
        },
      },
    },
    run: async (args, ports, call) => {
      const subtaskId = stringArg(args, 'subtask')

      if (Boolean(subtaskId) === Boolean(stringArg(args, 'card')))
        throw new ArgumentError('Give subtask, or card with into_card - one of them.')

      const author = await callAuthor(ports, call)

      if (subtaskId) {
        const place = cardBoardOf(args, call, ports, subtaskId)
        const subtask = subtaskOn(await ports.tracker.board(place), subtaskId)
        const title = stringArg(args, 'title') ?? subtask?.text ?? ''
        const description = textArg(args, 'description') ?? ''

        // Вид новой карточки - до переноса: отказ не оставит её без описания. Нет подзадачи - скажет правка.
        if (subtask) checkCardStyle({ title, description })

        const { created } = await applied(
          ports,
          place,
          { kind: 'subtask.extract', id: subtaskId },
          'subtask',
          author,
        )
        const id = created ?? ''
        const { board } = await applied(
          ports,
          place,
          { kind: 'card.update', id, fields: { title, description } },
          'subtask',
          author,
        )

        return cardPlaceView(board, id)
      }

      const { place, card } = await found(args, 'card', call, ports)
      const into = await found(args, 'into_card', call, ports)
      const text = stringArg(args, 'text')

      checkSubtaskStyle({ text: text ?? card.title }, 'text')

      const outcome = await applied(
        ports,
        place,
        {
          kind: 'card.absorb',
          id: card.id,
          intoId: into.card.id,
          ...(text !== undefined && { text }),
        },
        'card',
        author,
      )

      return outcomeView(into.card, cardOn(outcome.board, into.card.id))
    },
  },
]
