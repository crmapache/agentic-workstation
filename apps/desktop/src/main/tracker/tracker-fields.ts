import { isRecord } from '@shared/records'
import { SCENARIO_SCOPES } from '@shared/scenarios'
import type {
  TrackerDue,
  TrackerCode,
  TrackerRepeat,
  TrackerObstacle,
  TrackerScenario,
  TrackerCardFields,
} from '@shared/tracker'
import {
  TRACKER_LIMITS,
  TRACKER_PRIORITIES,
  TRACKER_REPEAT_MAX,
  TRACKER_REPEAT_UNITS,
} from '@shared/tracker'
import { dayNumber } from '@shared/tracker-repeat'

/**
 * Проверка полей правки: то, что пришло из окна или от модели, приводится к виду записи или
 * отказывает кодом. Окну и модели не верим - тип поля проверяется здесь, а не только в схеме.
 */

/** Ошибка правки с кодом для окна и слов MCP. */
export class TrackerError extends Error {
  constructor(readonly code: TrackerCode) {
    super(code)
  }
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const MAX_INPUTS = 50
/** id записи - UUID; длиннее - не id. */
const MAX_ID = 200

/** Заголовок: обязательный, одной строкой. */
export const titleOf = (value: unknown): string => {
  const title = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''

  if (!title) throw new TrackerError('badTitle')
  if (title.length > TRACKER_LIMITS.title) throw new TrackerError('tooLong')

  return title
}

/** Подзаголовок или описание: может быть пустым. */
export const textOf = (value: unknown, limit: number): string => {
  if (typeof value !== 'string') throw new TrackerError('tooLong')

  const text = value.trim()

  if (text.length > limit) throw new TrackerError('tooLong')

  return text
}

/** Настоящая дата календаря `YYYY-MM-DD` (не 31 февраля); null - не она. */
const realDate = (value: unknown): string | null => {
  const match = typeof value === 'string' ? DATE.exec(value) : null

  if (!match) return null

  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const real = new Date(year, month - 1, day)

  return real.getFullYear() === year && real.getMonth() === month - 1 && real.getDate() === day
    ? match[0]
    : null
}

/** Срок: настоящая дата календаря и, если есть, время суток. */
export const dueOf = (value: unknown): TrackerDue | null => {
  if (value === null) return null
  if (typeof value !== 'object') throw new TrackerError('badDue')

  const { date, time } = value as { date?: unknown; time?: unknown }
  const real = realDate(date)

  if (!real) throw new TrackerError('badDue')

  if (time !== null && time !== undefined && (typeof time !== 'string' || !TIME.test(time)))
    throw new TrackerError('badDue')

  return { date: real, time: typeof time === 'string' ? time : null }
}

/**
 * День группы (ADR 0181): настоящая дата календаря. null и пустая строка - группа не стоит за
 * день: модель снимает день пустой строкой, как пустым подзаголовком.
 */
export const dayOf = (value: unknown): string | null => {
  if (value === null || value === '') return null

  const day = realDate(value)

  if (!day) throw new TrackerError('badDay')

  return day
}

/**
 * Повтор: правило без срока. Начало (start) можно не присылать - пустое начало правка возьмёт от
 * срока карточки; дни недели - только у недельного повтора по расписанию.
 */
export const repeatOf = (value: unknown): TrackerRepeat | null => {
  if (value === null) return null
  if (typeof value !== 'object' || Array.isArray(value)) throw new TrackerError('badRepeat')

  const raw = value as Record<string, unknown>
  const every = raw.every ?? 1
  const weekdays = raw.weekdays ?? []
  const start = raw.start ?? ''
  const fromDone = raw.fromDone ?? false
  const unit = TRACKER_REPEAT_UNITS.find((one) => one === raw.unit)

  if (
    !unit ||
    typeof every !== 'number' ||
    !Number.isInteger(every) ||
    every < 1 ||
    every > TRACKER_REPEAT_MAX ||
    !Array.isArray(weekdays) ||
    weekdays.some((day) => !Number.isInteger(day) || Number(day) < 1 || Number(day) > 7) ||
    typeof start !== 'string' ||
    (start !== '' && dayNumber(start) === null) ||
    typeof fromDone !== 'boolean'
  )
    throw new TrackerError('badRepeat')

  return {
    every,
    unit,
    weekdays:
      unit === 'week' && !fromDone ? [...new Set(weekdays as number[])].sort((a, b) => a - b) : [],
    start,
    fromDone,
  }
}

const shortText = (value: unknown, limit: number): string => {
  if (typeof value !== 'string' || !value.trim() || value.length > limit)
    throw new TrackerError('badScenario')

  return value.trim()
}

/** Сценарий карточки: какой и чем заполнить; null - отвязать. */
export const scenarioOf = (value: unknown): TrackerScenario | null => {
  if (value === null) return null
  if (typeof value !== 'object') throw new TrackerError('badScenario')

  const raw = value as Record<string, unknown>
  const scope = raw.scope ?? 'project'

  if (!(SCENARIO_SCOPES as readonly unknown[]).includes(scope))
    throw new TrackerError('badScenario')

  const inputs: Record<string, string> = {}
  const rawInputs = raw.inputs ?? {}

  if (typeof rawInputs !== 'object' || rawInputs === null || Array.isArray(rawInputs))
    throw new TrackerError('badScenario')

  const pairs = Object.entries(rawInputs)

  // Все поля вместе - не длиннее описания: запись карточки должна влезть в облако одним шифром.
  if (
    pairs.length > MAX_INPUTS ||
    pairs.reduce((sum, [, text]) => sum + String(text).length, 0) > TRACKER_LIMITS.description
  )
    throw new TrackerError('badScenario')

  for (const [name, text] of pairs) {
    if (typeof text !== 'string' || text.length > TRACKER_LIMITS.description)
      throw new TrackerError('badScenario')

    inputs[shortText(name, 100)] = text
  }

  return {
    scenarioId: shortText(raw.scenarioId, 200),
    scope: scope as TrackerScenario['scope'],
    provider:
      raw.provider === null || raw.provider === undefined ? null : shortText(raw.provider, 100),
    inputs,
  }
}

/**
 * Кого ждёт карточка (ADR 0230): список id без повторов, не длиннее потолка. Что это живые
 * карточки той же доски и что ожидание не замкнулось в круг, проверяет правка - ей нужна доска.
 */
export const blockerListOf = (value: unknown): string[] => {
  if (
    !Array.isArray(value) ||
    value.some((id) => typeof id !== 'string' || !id.trim() || id.length > MAX_ID)
  )
    throw new TrackerError('badBlocker')

  const ids = [...new Set((value as string[]).map((id) => id.trim()))]

  if (ids.length > TRACKER_LIMITS.blockers) throw new TrackerError('badBlocker')

  return ids
}

/** id обстоятельства - имя поля записи: ничего, кроме букв, цифр и дефиса. */
const OBSTACLE_ID = /^[\w-]{1,64}$/

/**
 * Обстоятельства, которых ждёт карточка (ADR 0274): список целиком, каждое - одной строкой. id
 * можно не прислать. Два с одним текстом - одно обстоятельство.
 */
export const obstacleListOf = (value: unknown): TrackerObstacle[] => {
  if (!Array.isArray(value)) throw new TrackerError('badObstacle')

  const list = new Map<string, TrackerObstacle>()

  for (const one of value as unknown[]) {
    const raw = isRecord(one) ? one : {}
    const text = typeof raw['text'] === 'string' ? raw['text'].replace(/\s+/g, ' ').trim() : ''
    const id = raw['id'] ?? ''

    if (!text || typeof id !== 'string' || (id !== '' && !OBSTACLE_ID.test(id)))
      throw new TrackerError('badObstacle')
    if (text.length > TRACKER_LIMITS.obstacle) throw new TrackerError('tooLong')
    if (!list.has(text)) list.set(text, { id, text, done: raw['done'] === true })
  }

  if (list.size > TRACKER_LIMITS.obstacles) throw new TrackerError('badObstacle')

  return [...list.values()]
}

/**
 * Поля карточки из правки: только присланные, каждое проверено. title присылают всегда при
 * создании, при правке - если меняют.
 */
export const cardFieldsOf = (
  fields: Partial<Record<keyof TrackerCardFields, unknown>>,
): Partial<TrackerCardFields> => {
  const out: Partial<TrackerCardFields> = {}

  if (fields.title !== undefined) out.title = titleOf(fields.title)
  if (fields.subtitle !== undefined) out.subtitle = textOf(fields.subtitle, TRACKER_LIMITS.subtitle)
  if (fields.description !== undefined)
    out.description = textOf(fields.description, TRACKER_LIMITS.description)
  if (fields.due !== undefined) out.due = dueOf(fields.due)
  if (fields.repeat !== undefined) out.repeat = repeatOf(fields.repeat)
  if (fields.priority !== undefined) {
    if (!(TRACKER_PRIORITIES as readonly unknown[]).includes(fields.priority))
      throw new TrackerError('badTitle')

    out.priority = fields.priority as TrackerCardFields['priority']
  }
  if (fields.doing !== undefined) out.doing = fields.doing === true
  if (fields.done !== undefined) out.done = fields.done === true
  if (fields.scenario !== undefined) out.scenario = scenarioOf(fields.scenario)
  if (fields.blockedBy !== undefined) out.blockedBy = blockerListOf(fields.blockedBy)
  if (fields.obstacles !== undefined) out.obstacles = obstacleListOf(fields.obstacles)
  if (fields.autoRun !== undefined) out.autoRun = fields.autoRun === true

  return out
}
