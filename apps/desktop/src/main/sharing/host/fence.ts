import { isRecord } from '@shared/records'

/** Просьба гостя не из разрешённых: текст уходит ему отказом, процесс её не видит. */
export class FenceError extends Error {}

/**
 * Что сделать со строкой гостя: пустить (уже переписанной), ответить за процесс самому или
 * промолчать.
 */
export type Verdict = { pass: object } | { reply: object } | { drop: true }

export type LineFence = {
  fromGuest: (message: Record<string, unknown>) => Verdict
  /** Просит ли строка модель работать: исчерпанный потолок и пауза закрывают только такие. */
  startsTurn: (message: Record<string, unknown>) => boolean
  /** Отказ на такую строку словами её протокола. */
  refuse: (message: Record<string, unknown>, text: string) => object
  /** Вопрос процесса, на который за гостя отвечает сам хозяин; null - вопрос не из таких. */
  answerAgent?: (message: Record<string, unknown>) => object | null
  /** До передачи ответа в журнал и гостю хозяин может дождаться своей настройки процесса. */
  onResponse?: (
    response: Record<string, unknown>,
    send: (request: object) => void,
  ) => Record<string, unknown> | null
  /** Строка процесса к гостю; null - гостю её знать незачем. */
  fromAgent: (message: Record<string, unknown>) => object | null
}

export type Check = (value: unknown) => boolean

export const text =
  (max = 400): Check =>
  (value) =>
    typeof value === 'string' && value.length <= max

export const flag: Check = (value) => typeof value === 'boolean'

export const count: Check = (value) => typeof value === 'number' && Number.isSafeInteger(value)

export const oneOf =
  (...values: readonly string[]): Check =>
  (value) =>
    typeof value === 'string' && values.includes(value)

export const texts =
  (maxItems: number, max = 4096): Check =>
  (value) =>
    Array.isArray(value) && value.length <= maxItems && value.every(text(max))

/**
 * Только названные поля и только нужного вида. Лишнее поле выпадает молча: новая IDE гостя может
 * слать то, чего эта ещё не знает. Известное поле не того вида - отказ всей просьбе.
 */
export const pick = (
  params: unknown,
  checks: Readonly<Record<string, Check>>,
): Record<string, unknown> => {
  const source = isRecord(params) ? params : {}
  const kept: Record<string, unknown> = {}

  for (const [name, check] of Object.entries(checks)) {
    const value = source[name]

    if (value === undefined || value === null) continue
    if (!check(value)) throw new FenceError(`Not allowed on a shared account: ${name}`)

    kept[name] = value
  }

  return kept
}
