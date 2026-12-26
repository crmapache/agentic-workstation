import type { TrackerOp, TrackerCardFields } from '@shared/tracker'

import { stringArg, ArgumentError } from '../native-tools'
import type { NativeTool } from '../native-tools'
import { cardFieldsOf, TrackerError } from '../../../tracker/tracker-fields'
import type { TrackerPlace } from '../../../tracker/tracker-spaces'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import {
  noMove,
  textArg,
  cardIdArg,
  savedView,
  cardBoardOf,
  checkBefore,
  cardFieldsArg,
  checkBindings,
  trackerPlaceOf,
  CARD_FIELDS_SCHEMA,
} from './tracker-args'
import { slotOrder } from './tracker-views'
import { PROJECT_ARG } from './workstation-args'
import { trackerError } from './workstation-words'

/** Куда кладут карточки: колонка, недельный лист или его день. */
const GROUP_ARG = {
  type: 'string',
  description:
    'A column of a kanban list; for a weekly list the id of the list (the due of a card is its day, no due - "No date") or of its day.',
}

type NewCard = Partial<TrackerCardFields> & { title: string }

/** Карточка пачки; steps - номера карточек той же пачки (с 1), которых она ждёт. */
type Planned = { fields: NewCard; steps: number[]; where: string }

type Made = { id: string }

/** Карточек за один вызов: пачка из разговора, а не перенос целой доски. */
const BATCH_MAX = 100

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Отказ разбора - с тем, какая карточка пачки не прошла. */
const at = <T>(where: string, read: () => T): T => {
  try {
    return read()
  } catch (error) {
    if (error instanceof ArgumentError) throw new ArgumentError(`${where}: ${error.message}`)
    if (error instanceof TrackerError) throw trackerError(error.code, where)

    throw error
  }
}

/**
 * Карточка пачки: разобрана и проверена той же проверкой, что у правки трекера, - отказ по
 * сроку или длине виден до первой созданной карточки.
 */
const plannedCard = (value: unknown, where: string, ports: WorkstationPorts): NewCard =>
  at(where, () => {
    if (!isRecord(value)) throw new ArgumentError('a card is an object')

    const fields = { ...cardFieldsArg(value, ports), title: textArg(value, 'title') ?? '' }

    cardFieldsOf(fields)

    return fields
  })

/** Номера карточек той же пачки, которых карточка ждёт: только тех, что стоят выше неё. */
const stepsOf = (value: unknown, index: number, where: string): number[] => {
  if (value === undefined) return []
  if (
    !Array.isArray(value) ||
    value.some((one) => !Number.isInteger(one) || Number(one) < 1 || Number(one) > index)
  )
    throw new ArgumentError(
      `${where}.waits_for_steps: positions of cards earlier in this call, 1 for the first${index === 0 ? ' - the first card has none' : ''}`,
    )

  return [...new Set(value as number[])]
}

const planOf = (args: Record<string, unknown>, ports: WorkstationPorts): Planned[] => {
  const cards = args['cards']

  if (!Array.isArray(cards) || cards.length === 0)
    throw new ArgumentError('"cards" is a list of cards, at least one')
  if (cards.length > BATCH_MAX)
    throw new ArgumentError(`Up to ${BATCH_MAX} cards a call: split the list.`)

  return cards.map((card: unknown, index): Planned => {
    const where = `cards[${index}]`

    return {
      fields: plannedCard(card, where, ports),
      steps: stepsOf(isRecord(card) ? card['waits_for_steps'] : undefined, index, where),
      where,
    }
  })
}

/** Сценарии всех карточек пачки - до первой созданной: отказ называет карточку. */
const checkPlanned = async (ports: WorkstationPorts, projectPath: string, planned: Planned[]) => {
  for (const one of planned) {
    try {
      await checkBindings(ports, projectPath, [one.fields.scenario])
    } catch (error) {
      if (error instanceof ArgumentError) throw new ArgumentError(`${one.where}: ${error.message}`)

      throw error
    }
  }
}

/** Создать по плану; доска отказала посреди - словами, что не прошло и что уже легло. */
const createAll = async (
  ports: WorkstationPorts,
  place: TrackerPlace,
  groupId: string,
  planned: Planned[],
): Promise<Made[]> => {
  const made: Made[] = []
  const make = async (op: TrackerOp, where: string) => {
    const outcome = await ports.tracker.apply(place, op)

    if (outcome.ok && outcome.created) return outcome.created

    const words = trackerError(outcome.ok ? 'notFound' : outcome.code, where).message
    const kept = made.length > 0 ? JSON.stringify(made) : 'nothing'

    throw new ArgumentError(`${words} Stopped there. Made before it (kept on the board): ${kept}.`)
  }

  for (const card of planned) {
    const steps = card.steps.flatMap((step) => made[step - 1]?.id ?? [])
    const blockedBy = [...new Set([...(card.fields.blockedBy ?? []), ...steps])]
    const fields = { ...card.fields, ...(blockedBy.length > 0 && { blockedBy }) }

    made.push({ id: await make({ kind: 'card.create', groupId, fields }, card.where) })
  }

  return made
}

/** Карточки трекера: одна - создать или править, пачка - из разговора на доску. */
export const TRACKER_CARD_TOOLS: NativeTool<WorkstationPorts>[] = [
  {
    name: 'tracker_save_card',
    description: [
      'Create a card or change one (id: give only what changes; to move it use tracker_move).',
      'A new card goes to the end of a group (group_id: a column of a kanban list; for a weekly list the id of the list - the due of the card is its day - or the id of a day); before_id puts it before that card instead.',
      'Did the work of a card the user gave you in the chat - close it yourself once it is done and checked: id and done: true. Something is left or waits for the user - keep it open and say what in a comment (tracker_comment).',
      'A next step of the work is a task of the same list; a task that can be done only after other tasks are (from any list, even a check later that a task worked) waits for them: waits_for; what is not a card (an answer, a release, access) goes to obstacles, and you mark it done there when it happens. Until all of that is done it is blocked - it cannot be marked done or sent to a queue.',
    ].join(' '),
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ARG,
        id: {
          type: 'string',
          description:
            'The card to change: its id, link aw://tracker/card/<id> or number (#412). Without it a new one is made.',
        },
        group_id: GROUP_ARG,
        before_id: { type: 'string' },
        ...CARD_FIELDS_SCHEMA,
      },
    },
    run: async (args, ports, call) => {
      const reference = stringArg(args, 'id')
      const id = reference && cardIdArg(reference, ports, 'id')
      const place = id ? cardBoardOf(args, call, ports, id) : trackerPlaceOf(args, call, ports)
      const fields = cardFieldsArg(args, ports)

      if (id) noMove(args, ['group_id', 'before_id'])

      await checkBindings(ports, place.rootPath, [fields.scenario])

      if (id) return savedView(args, call, ports, { kind: 'card.update', id, fields }, place)

      const groupId = stringArg(args, 'group_id')
      const beforeId = stringArg(args, 'before_id') ?? null

      if (!groupId)
        throw new ArgumentError(
          'A new card needs group_id: a column of a kanban list, a weekly list or its day.',
        )

      if (beforeId) {
        checkBefore(await ports.tracker.board(place), beforeId, { kind: 'task', parentId: groupId })
      }

      return savedView(args, call, ports, {
        kind: 'card.create',
        groupId,
        beforeId,
        fields: { ...fields, title: fields.title ?? '' },
      })
    },
  },
  {
    name: 'tracker_add_cards',
    description: [
      'Add tasks to the end of a group in one call: the way to turn a plan agreed in the chat into cards.',
      'The steps of the plan are the tasks, in order. Into a weekly list each card goes to the day of its due. A task that can start only after others are done waits for them: waits_for (cards already on the board) or waits_for_steps (cards earlier in this call).',
      'Then send the group to a queue (tracker_send_to_queue) if its cards have scenarios.',
      'Every card is checked before the first one is made; if the board still refuses one, it stops there and says which and what was made.',
    ].join(' '),
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ARG,
        group_id: GROUP_ARG,
        cards: {
          type: 'array',
          description: `Tasks in order, up to ${BATCH_MAX}.`,
          items: {
            type: 'object',
            properties: {
              ...CARD_FIELDS_SCHEMA,
              waits_for_steps: {
                type: 'array',
                items: { type: 'number' },
                description:
                  'Cards earlier in this call this one waits for, by position: 1 is the first card of cards.',
              },
            },
            required: ['title'],
          },
        },
      },
      required: ['group_id', 'cards'],
    },
    run: async (args, ports, call) => {
      const place = trackerPlaceOf(args, call, ports)
      const groupId = stringArg(args, 'group_id', true)
      const planned = planOf(args, ports)

      if (!slotOrder(await ports.tracker.board(place), { kind: 'task', parentId: groupId }))
        throw trackerError('notFound', 'group_id')

      await checkPlanned(ports, place.rootPath, planned)

      return { group_id: groupId, created: await createAll(ports, place, groupId, planned) }
    },
  },
]
