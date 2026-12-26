import { dateOfDay, dayNumber, weekdayOf } from '@shared/tracker-repeat'

/**
 * День из названия колонки прежней доски (ADR 0289): «Понедельник, 7 декабря», «Mon, Dec 7»,
 * «2026-12-07». Поле дня у группы появилось позже самих недель (ADR 0181), и у старых колонок день
 * записан только словами. Колонка - день, лишь когда в названии нет ничего, кроме дня: «Бюджет, 7
 * ноября» - работа, а не день.
 */

const LOCALES = ['en', 'ru', 'es']
const DAY_MS = 24 * 60 * 60 * 1000
/** 2024-01-01 - понедельник. */
const A_MONDAY = Date.UTC(2024, 0, 1)

const plain = (word: string) => word.toLocaleLowerCase().replace(/\.$/, '')

/** Слова всех языков → номер: месяцы (и в родительном падеже: «декабря») и дни недели с понедельника. */
const namesOf = (count: number, momentOf: (index: number) => number, part: 'month' | 'weekday') => {
  const names = new Map<string, number>()

  for (const locale of LOCALES) {
    for (const width of ['long', 'short'] as const) {
      const formats =
        part === 'month'
          ? [{ month: width }, { month: width, day: 'numeric' as const }]
          : [{ weekday: width }]

      for (const options of formats) {
        const format = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' })

        for (let index = 0; index < count; index += 1) {
          const word = format.formatToParts(momentOf(index)).find((one) => one.type === part)?.value

          if (word) names.set(plain(word), index + 1)
        }
      }
    }
  }

  return names
}

let words: { months: Map<string, number>; weekdays: Map<string, number> } | null = null

const wordsOf = () =>
  (words ??= {
    months: namesOf(12, (index) => Date.UTC(2024, index, 15), 'month'),
    weekdays: namesOf(7, (index) => A_MONDAY + index * DAY_MS, 'weekday'),
  })

/** Колонку дня заводят недалеко от самого дня; дальше полугода совпал только день недели. */
const NEAR_DAYS = 183

const ISO = /^\d{4}-\d{2}-\d{2}$/

/** Слова между числом и месяцем в испанской дате: «7 de diciembre». */
const FILLERS = new Set(['de', 'del'])

const pad = (value: number) => String(value).padStart(2, '0')

/**
 * Дата из названия; near - когда колонку завели (мс): год в названии не пишут, и берётся
 * ближайший, в котором день недели сходится. null - название не день.
 */
export const dayInTitle = (title: string, near: number): string | null => {
  const text = title.trim()

  if (ISO.test(text)) return dayNumber(text) === null ? null : text

  const { months, weekdays } = wordsOf()
  let month: number | null = null
  let date: number | null = null
  let year: number | null = null
  let weekday: number | null = null

  for (const raw of text.split(/[\s,./]+/).filter(Boolean)) {
    const word = plain(raw)

    if (/^\d{4}$/.test(word) && year === null) year = Number(word)
    else if (/^\d{1,2}$/.test(word) && date === null) date = Number(word)
    else if (months.has(word) && month === null) month = months.get(word) ?? null
    else if (weekdays.has(word) && weekday === null) weekday = weekdays.get(word) ?? null
    else if (!FILLERS.has(word)) return null
  }

  if (month === null || date === null) return null

  const around = new Date(near).getUTCFullYear()
  const far = (day: number) => Math.abs(day - near / DAY_MS)
  const [day] = (year === null ? [around - 1, around, around + 1] : [year])
    .map((one) => dayNumber(`${one}-${pad(month)}-${pad(date)}`))
    .filter((one): one is number => one !== null)
    .filter((one) => weekday === null || weekdayOf(one) === weekday)
    .filter((one) => year !== null || far(one) <= NEAR_DAYS)
    .sort((a, b) => far(a) - far(b))

  return day === undefined ? null : dateOfDay(day)
}

/** Слова недели рядом с датами: «Неделя 7-13 декабря», «Week of Dec 7». */
const WEEK_WORDS = new Set(['неделя', 'week', 'semana', 'of', 'to', 'с', 'по', 'al'])

/** В тексте нет ничего, кроме дат: сетка недели говорит то же самое. */
export const saysOnlyDates = (text: string): boolean => {
  const { months, weekdays } = wordsOf()

  return text
    .split(/[\s,./:-]+/)
    .filter(Boolean)
    .map(plain)
    .every(
      (word) =>
        /^\d+$/.test(word) ||
        months.has(word) ||
        weekdays.has(word) ||
        FILLERS.has(word) ||
        WEEK_WORDS.has(word),
    )
}
