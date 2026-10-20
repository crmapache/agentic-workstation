import type { DayRecord } from './day-record'
import { emptyDay, foldDays, decodeDay, encodeDay } from './day-record'
import { isDay, localDay, hourOfDay } from './stats-dates'
import { HOUR_MS } from './stats.constants'

/** Проект книги: имя и дни. Ключ - хэш пути (stats-keys.ts), сам путь в книгу не пишется. */
export type ProjectRecord = { name: string; days: Map<string, DayRecord> }

/**
 * Токены одной папки транскриптов по часам с начала эпохи, а не по дням: час эпохи один и
 * тот же в любом поясе, и перелёт через шесть поясов не разложит одни ответы в разные дни.
 * Календарь применяется на выходе (tokensByDay).
 */
export type TokenHome = {
  hours: Map<number, number>
  /** Когда папку дочитали в последний раз; 0 - ни разу. */
  readAt: number
}

/** Всё, что помнит статистика: дни проектов, моменты тиров ачивок, токены по часам. */
export type StatsBook = {
  /** Когда книга начала считать; 0 - ещё ни разу. */
  since: number
  projects: Map<string, ProjectRecord>
  /** id ачивки → тир → когда взят. */
  earned: Map<string, Map<number, number>>
  /** Папка транскриптов (хэш пути) → её токены. */
  tokens: Map<string, TokenHome>
  /** Телефонов, когда-либо привязанных к IDE. */
  devicesPaired: number
  /** По какой версии правил записаны моменты тиров (achievement-rules.ts). */
  rulesVersion: number
}

export const emptyBook = (): StatsBook => ({
  since: 0,
  projects: new Map(),
  earned: new Map(),
  tokens: new Map(),
  devicesPaired: 0,
  rulesVersion: 0,
})

/** День проекта, заведённый, если его не было. */
export const dayOf = (book: StatsBook, key: string, name: string, day: string): DayRecord => {
  const project = book.projects.get(key) ?? { name, days: new Map<string, DayRecord>() }

  if (name) project.name = name

  book.projects.set(key, project)

  const record = project.days.get(day) ?? emptyDay()

  project.days.set(day, record)

  return record
}

/**
 * Дни всех проектов, свёрнутые по дате, - дни машины, их и считает вкладка: статистика про
 * день человека, а не проекта. По порядку дат.
 */
export const daysTogether = (book: StatsBook): Map<string, DayRecord> => {
  const out = new Map<string, DayRecord>()

  for (const project of book.projects.values()) {
    for (const [day, record] of project.days)
      out.set(day, foldDays(out.get(day) ?? emptyDay(), record))
  }

  return new Map([...out].sort(([left], [right]) => left.localeCompare(right)))
}

/**
 * Чтение папки - в книгу: каждый час по большему из известного и прочитанного. Чтение
 * свежих файлов видит старые часы частично (возобновлённый разговор несёт прошлые ответы),
 * и часть не должна заменить целое.
 */
export const recordTokens = (home: TokenHome, read: ReadonlyMap<number, number>, at: number) => {
  for (const [hour, tokens] of read) {
    if (tokens > (home.hours.get(hour) ?? 0)) home.hours.set(hour, tokens)
  }

  home.readAt = Math.max(home.readAt, at)
}

/** Токены всех папок по дням машины: 24 часа на день, полночь первой; пустые дни не идут. */
export const tokensByDay = (book: StatsBook): Map<string, number[]> => {
  const out = new Map<string, number[]>()

  for (const home of book.tokens.values()) {
    for (const [hour, tokens] of home.hours) {
      if (tokens <= 0) continue

      const at = hour * HOUR_MS
      const day = out.get(localDay(at)) ?? Array.from({ length: 24 }, () => 0)
      const local = hourOfDay(at)

      day[local] = (day[local] ?? 0) + tokens
      out.set(localDay(at), day)
    }
  }

  return out
}

/** Книга в файл. Пишется руками, а не сериализатором: Map и Set JSON не знает. */
export const encodeBook = (book: StatsBook): Record<string, unknown> => ({
  version: 1,
  since: book.since,
  devicesPaired: book.devicesPaired,
  rules: book.rulesVersion,
  projects: Object.fromEntries(
    [...book.projects].map(([key, project]) => [
      key,
      {
        name: project.name,
        days: Object.fromEntries(
          [...project.days].map(([day, record]) => [day, encodeDay(record)]),
        ),
      },
    ]),
  ),
  earned: Object.fromEntries(
    [...book.earned].map(([id, tiers]) => [id, Object.fromEntries(tiers)]),
  ),
  tokens: Object.fromEntries(
    [...book.tokens].map(([key, home]) => [
      key,
      { readAt: home.readAt, hours: Object.fromEntries(home.hours) },
    ]),
  ),
})

const recordOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const numberOf = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0

/** Числа по ключам-числам: битые ключ или значение пропускаются. */
const numbersByNumber = (value: unknown): Map<number, number> =>
  new Map(
    Object.entries(recordOf(value))
      .map(([key, count]): [number, number] => [Number(key), numberOf(count)])
      .filter(([key, count]) => Number.isInteger(key) && count > 0),
  )

/** Книга из файла; null - это не книга (не объект). Битое поле - пусто, а не отказ. */
export const decodeBook = (value: unknown): StatsBook | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null

  const root = value as Record<string, unknown>
  const book = emptyBook()

  book.since = numberOf(root['since'])
  book.devicesPaired = numberOf(root['devicesPaired'])
  book.rulesVersion = numberOf(root['rules'])

  for (const [key, entry] of Object.entries(recordOf(root['projects']))) {
    const project = recordOf(entry)
    const days = new Map<string, DayRecord>()

    for (const [day, record] of Object.entries(recordOf(project['days']))) {
      if (isDay(day)) days.set(day, decodeDay(record))
    }

    book.projects.set(key, {
      name: typeof project['name'] === 'string' ? project['name'] : '',
      days,
    })
  }

  for (const [id, tiers] of Object.entries(recordOf(root['earned']))) {
    const moments = numbersByNumber(tiers)

    if (moments.size > 0) book.earned.set(id, moments)
  }

  for (const [key, entry] of Object.entries(recordOf(root['tokens']))) {
    const home = recordOf(entry)

    book.tokens.set(key, {
      readAt: numberOf(home['readAt']),
      hours: numbersByNumber(home['hours']),
    })
  }

  return book
}
