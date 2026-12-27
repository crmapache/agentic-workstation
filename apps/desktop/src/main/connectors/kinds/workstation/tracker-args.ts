import { basename } from 'node:path'

import { isRecord } from '@shared/records'
import { SCENARIO_SCOPES } from '@shared/scenarios'
import type {
  TrackerOp,
  TrackerBoard,
  TrackerObstacle,
  TrackerPriority,
  TrackerScenario,
  TrackerCardFields,
} from '@shared/tracker'
import { TRACKER_PRIORITIES } from '@shared/tracker'
import type { TrackerAuthor } from '@shared/tracker-comments'
import { cardIdOf, cardNumberIn } from '@shared/tracker-link'
import { openSubtasks } from '@shared/tracker-subtasks'

import { stringArg, ArgumentError } from '../native-tools'
import type { NativeCall } from '../native-tools'
import type { TrackerPlace } from '../../../tracker/tracker-spaces'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { CARD_STYLE } from './tracker-card-style'
import { dueArg } from './tracker-due-arg'
import { repeatArg, autoRunArg, REPEAT_FIELDS_SCHEMA } from './tracker-repeat-args'
import { NEW_SUBTASKS_SCHEMA } from './tracker-subtask-args'
import type { Slot } from './tracker-views'
import { locate, cardsOf, dueText, slotOrder } from './tracker-views'
import {
  oneOfArg,
  inputsArg,
  projectOf,
  recordArg,
  unattendedProviderArg,
} from './workstation-args'
import { trackerError, scenarioError } from './workstation-words'

/**
 * Аргументы инструментов трекера (ADR 0101): место доски и поля карточки словами модели. Тип и
 * форма проверяются здесь, чтобы отказ говорил, какой аргумент не тот; настоящая ли дата и не
 * длинен ли текст - решает правка трекера, её отказ уходит словами workstation-words.
 */

/**
 * Доска проекта вызова: путь, имя и отметка дома - как у окна (trackerPlaceOf каналов). Проект
 * разговора, которого нет ни среди открытых, ни среди недавних (задание давно закрытого проекта),
 * узнаётся по имени папки.
 */
export const trackerPlaceOf = (
  args: Record<string, unknown>,
  call: NativeCall,
  ports: WorkstationPorts,
): TrackerPlace => placeOfPath(projectOf(args, call, ports.projects), ports)

/** Доска по пути проекта: имя и отметка дома - у открытого или недавнего, иначе имя папки. */
export const placeOfPath = (
  rootPath: string,
  ports: Pick<WorkstationPorts, 'projects'>,
): TrackerPlace => {
  const state = ports.projects.state()
  const open = state.projects.find((project) => project.rootPath === rootPath)
  const ref = open ?? state.recentProjects.find((project) => project.rootPath === rootPath)

  return { rootPath, name: ref?.name ?? basename(rootPath), home: open?.home === true }
}

/**
 * Проекты, на чьих досках лежит запись, проект разговора - первым: карточку в чате называют ссылкой
 * или номером, и лежать она может не на доске этого проекта.
 */
export const pathsWith = (id: string, call: NativeCall, ports: WorkstationPorts): string[] => {
  const own = call.launch?.projectPath

  return ports.tracker.pathsOf(id).sort((a, b) => Number(b === own) - Number(a === own))
}

/**
 * Доска карточки, которую меняют: названный проект, иначе та, где карточка лежит. Нигде не видна -
 * доска проекта разговора: отказ «нет такой» скажет правка.
 */
export const cardBoardOf = (
  args: Record<string, unknown>,
  call: NativeCall,
  ports: WorkstationPorts,
  id: string,
): TrackerPlace => {
  const [path] = args['project'] === undefined ? pathsWith(id, call, ports) : []

  return path === undefined ? trackerPlaceOf(args, call, ports) : placeOfPath(path, ports)
}

/**
 * Что осталось в карточке, которую не дали закрыть (ADR 0296): неотмеченные подзадачи с id и чего
 * ждут - модель видит, что доделать, не читая карточку заново.
 */
const leftOf = (board: TrackerBoard, op: TrackerOp): string => {
  const card = 'id' in op ? cardsOf(board).find((one) => one.id === op.id) : undefined
  const left = openSubtasks(card?.subtasks ?? []).map(
    (one) => `"${one.text}"${one.waits ? ` (waits for ${one.waits})` : ''} - id ${one.id}`,
  )

  return left.length > 0 ? ` Left: ${left.join('; ')}.` : ''
}

/** Правка доски; отказ - словами, where - что из пачки не прошло. */
export const applied = async (
  ports: WorkstationPorts,
  place: TrackerPlace,
  op: TrackerOp,
  where?: string,
  author?: TrackerAuthor,
) => {
  const outcome = await ports.tracker.apply(place, op, author)

  if (outcome.ok) return outcome
  if (outcome.code !== 'openSubtasks') throw trackerError(outcome.code, where)

  const { message } = trackerError(outcome.code, where)

  throw new ArgumentError(message + leftOf(await ports.tracker.board(place), op))
}

/** Сохранённое - как его покажет доска (place - чья): модель видит, что легло, и id нового. */
export const savedView = async (
  args: Record<string, unknown>,
  call: NativeCall,
  ports: WorkstationPorts,
  op: TrackerOp,
  place = trackerPlaceOf(args, call, ports),
) => {
  const outcome = await applied(ports, place, op)
  const id = outcome.created ?? ('id' in op ? op.id : '')
  const view = locate(outcome.board, id)?.view ?? { id }

  // Повторяющаяся карточка не стала сделанной - модель должна понять, что это и есть «сделано».
  return outcome.repeated
    ? {
        ...view,
        note: `A repeating card: done for this time, its due moved to ${dueText(outcome.repeated.due)}.`,
      }
    : view
}

/** Только присланное: правка без ключа поле не трогает, а undefined в правке не место. */
export const present = <T extends Record<string, unknown>>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, one]) => one !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>
  }

/** Правка без переноса: место меняет tracker_move, а не молча пропущенный аргумент. */
export const noMove = (args: Record<string, unknown>, keys: readonly string[]) => {
  const given = keys.filter((key) => args[key] !== undefined)

  if (given.length > 0)
    throw new ArgumentError(`${given.join(', ')}: to move it, use tracker_move.`)
}

/**
 * before_id - сосед в том месте, куда встаёт запись: иначе правка молча поставила бы её в конец.
 * Места нет на открытой доске - решит правка (нет такого, архив, чужая доска).
 */
export const checkBefore = (
  board: TrackerBoard,
  beforeId: string | null,
  slot: Slot,
  movingId?: string,
) => {
  const order = slotOrder(board, slot)?.filter((id) => id !== movingId)

  if (beforeId && order && !order.includes(beforeId)) {
    throw new ArgumentError(
      `"before_id" ${beforeId} is not there. In order: ${order.join(', ') || 'nothing yet'}.`,
    )
  }
}

/** Текст, который можно очистить: нет ключа - не меняется, null или '' - пусто. */
export const textArg = (args: Record<string, unknown>, key: string): string | undefined => {
  const value = args[key]

  if (value === undefined) return undefined
  if (value === null) return ''
  if (typeof value !== 'string') throw new ArgumentError(`"${key}" must be a string`)

  return value
}

const priorityArg = (value: unknown): TrackerPriority => {
  const found = TRACKER_PRIORITIES.find((priority) => priority === value)

  if (!found) throw new ArgumentError('"priority" is 1 (most urgent), 2, 3 or 4 (none)')

  return found
}

/**
 * Сценарий карточки; null - отвязать. Провайдер - только тот, что работает без человека: иначе
 * карточка встала бы в очередь и отказала бы там.
 */
const bindingArg = (args: Record<string, unknown>): TrackerScenario | null => {
  if (args['scenario'] === null) return null

  const value = recordArg(args, 'scenario') ?? {}
  const scope = value['scope'] === undefined ? 'project' : oneOfArg(value, 'scope', SCENARIO_SCOPES)

  return {
    scenarioId: stringArg(value, 'scenario_id', true),
    scope,
    provider: unattendedProviderArg(value) ?? null,
    inputs: inputsArg(value),
  }
}

/**
 * Карточка словами модели: ссылка aw://tracker/card/<id>, номер (#412 - один счёт на все проекты,
 * ADR 0229) или id. Номера нет ни у одной карточки - отказ словами; есть ли карточка с таким id,
 * решает правка.
 */
export const cardIdArg = (reference: string, ports: WorkstationPorts, key = 'card'): string => {
  const number = cardNumberIn(reference)

  if (number === null) return cardIdOf(reference)

  const id = ports.tracker.cardByNumber(number)

  if (id === null)
    throw new ArgumentError(`${key}: no card #${number} on the boards this conversation may see.`)

  return id
}

/** Кого карточка ждёт (ADR 0230): список карточек словами модели; null или [] - никого. */
const waitsForArg = (value: unknown, ports: WorkstationPorts): string[] => {
  if (value === null) return []
  if (!Array.isArray(value) || value.some((one) => typeof one !== 'string'))
    throw new ArgumentError(
      '"waits_for" is a list of cards - links, numbers (#412) or ids; empty to clear',
    )

  return value.map((one: string) => cardIdArg(one, ports, 'waits_for'))
}

/**
 * Чего карточка ждёт, кроме карточек (ADR 0274): список целиком, каждое - текстом или { text, done }.
 * Уже стоящее на карточке доска узнаёт по тексту. null или [] - ничего.
 */
const obstaclesArg = (value: unknown): TrackerObstacle[] => {
  const list: unknown = value ?? []

  if (!Array.isArray(list))
    throw new ArgumentError('"obstacles" is a list of { text, done }; empty to clear')

  return list.map((one: unknown): TrackerObstacle => {
    if (typeof one === 'string') return { id: '', text: one, done: false }
    if (!isRecord(one) || typeof one['text'] !== 'string')
      throw new ArgumentError(
        'Each of "obstacles" is { text, done }: text says what the card waits for',
      )
    if (one['done'] !== undefined && typeof one['done'] !== 'boolean')
      throw new ArgumentError('"done" of an obstacle must be true or false')

    return { id: '', text: one['text'], done: one['done'] === true }
  })
}

/** Поля карточки из аргументов: только присланные, каждое приведено к виду правки. */
export const cardFieldsArg = (
  args: Record<string, unknown>,
  ports: WorkstationPorts,
): Partial<TrackerCardFields> => {
  const fields: Partial<TrackerCardFields> = {}
  const title = textArg(args, 'title')
  const subtitle = textArg(args, 'subtitle')
  const description = textArg(args, 'description')

  if (title !== undefined) fields.title = title
  if (subtitle !== undefined) fields.subtitle = subtitle
  if (description !== undefined) fields.description = description
  if (args['due'] !== undefined) fields.due = dueArg(args['due'])
  if (args['priority'] !== undefined) fields.priority = priorityArg(args['priority'])
  if (args['in_progress'] !== undefined) {
    if (typeof args['in_progress'] !== 'boolean')
      throw new ArgumentError('"in_progress" must be true or false')

    fields.doing = args['in_progress']
  }
  if (args['done'] !== undefined) {
    if (typeof args['done'] !== 'boolean') throw new ArgumentError('"done" must be true or false')

    fields.done = args['done']
  }
  if (args['scenario'] !== undefined) fields.scenario = bindingArg(args)
  if (args['waits_for'] !== undefined) fields.blockedBy = waitsForArg(args['waits_for'], ports)
  if (args['obstacles'] !== undefined) fields.obstacles = obstaclesArg(args['obstacles'])
  if (args['repeat'] !== undefined) fields.repeat = repeatArg(args['repeat'])
  if (args['auto_run'] !== undefined) fields.autoRun = autoRunArg(args['auto_run'])

  return fields
}

/**
 * Привязанные сценарии есть на полке, а их поля - у сценария: ошибку модель видит сразу, а не
 * при отправке в очередь, когда разговор о карточках уже позади.
 */
export const checkBindings = async (
  ports: WorkstationPorts,
  projectPath: string,
  bindings: readonly (TrackerScenario | null | undefined)[],
): Promise<void> => {
  for (const binding of bindings) {
    if (!binding) continue

    const scenario = await ports.scenarios.fetch(projectPath, binding.scenarioId, binding.scope)

    if (!scenario)
      throw scenarioError('scenarioGone', `(${binding.scope} shelf, id ${binding.scenarioId})`)

    const names = scenario.inputs.map((input) => input.name).filter((name) => name.trim())
    const unknown = Object.keys(binding.inputs).filter((name) => !names.includes(name))

    if (unknown.length > 0) {
      throw new ArgumentError(
        `The scenario ${scenario.id} has no input ${unknown.join(', ')}. Its inputs: ${names.join(', ') || 'none'}.`,
      )
    }
  }
}

/** Схема полей карточки: одна у tracker_save_card и tracker_add_cards. */
export const CARD_FIELDS_SCHEMA = {
  title: {
    type: 'string',
    description: `What to do, clear without opening the card, up to ${CARD_STYLE.title} characters.`,
  },
  subtitle: {
    type: 'string',
    description: `One phrase: what is going on now or who it waits for, up to ${CARD_STYLE.subtitle} characters.`,
  },
  description: {
    type: 'string',
    description:
      'The task itself; a new card needs it. First one to three short paragraphs in your own words: what the task is and why. Then "Done when: ...". Then a line --- and under it links, quotes, the ticket and details. Rewrite it when the task itself changes and say what changed in a comment; news on the work goes to tracker_comment, steps to subtasks, not here.',
  },
  due: {
    type: 'string',
    description:
      'The due of the whole card, YYYY-MM-DD or YYYY-MM-DD HH:MM, local time. Empty or null clears it (and its repeat). A step with another day has its own due (subtasks).',
  },
  // Без enum: Gemini (Antigravity) принимает перечисление только у строк.
  priority: { type: 'number', description: '1 (most urgent), 2, 3 or 4 (none, the default).' },
  in_progress: {
    type: 'boolean',
    description:
      'Someone is working on the card now. true on a done card reopens it; done: true clears it.',
  },
  done: {
    type: 'boolean',
    description:
      'A card that still waits for something (blocked) or has subtasks left cannot be marked done.',
  },
  waits_for: {
    type: 'array',
    items: { type: 'string' },
    description:
      'The cards this one waits for: it can be done only after all of them are - several allowed, from any list of the board. Links, numbers (#412) or ids; the whole list, empty to clear.',
  },
  obstacles: {
    type: 'array',
    description:
      'Only what stops the whole card - without it nothing in it can be started (access, a release) - and is not a card, each in short words. When one step waits for something, that is a subtask with waits_for. Until every one has happened (done: true) the card is blocked. The whole list as it should be, with the ones already there (known by their text); empty to clear.',
    items: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'What has to happen, up to 300 characters.' },
        done: { type: 'boolean', description: 'It has happened. Default false.' },
      },
      required: ['text'],
    },
  },
  subtasks: NEW_SUBTASKS_SCHEMA,
  scenario: {
    type: 'object',
    description:
      'Scenario the card runs when sent to a queue (list_scenarios); null unbinds. Input values may hold {{card}} (title, subtitle, description and subtasks together), {{title}}, {{subtitle}}, {{description}}, {{subtasks}} - filled in at send time. An input not given: the first one gets {{card}}, others stay empty.',
    properties: {
      scenario_id: { type: 'string' },
      scope: { type: 'string', enum: [...SCENARIO_SCOPES], description: 'Default project.' },
      provider: {
        type: 'string',
        description:
          'claude, codex, kimi or opencode. Default: the provider the scenario is written for.',
      },
      inputs: { type: 'object', description: 'Input name -> text.' },
    },
    required: ['scenario_id'],
  },
  ...REPEAT_FIELDS_SCHEMA,
}
