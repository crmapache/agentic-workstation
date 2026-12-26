import { dateOfDay, dayNumber, weekdayOf } from './tracker-repeat'

/**
 * Дни недельного листа (ADR 0289). Записи у дня нет: карточка стоит в нём своим сроком, поэтому
 * дата и место не могут разойтись. Группой с id день остаётся для всего, что работает с группами, -
 * перенос, очередь, сортировка ИИ, ссылка в чат: id выводится из листа и даты.
 */

const NO_DATE = 'none'

const DAY_GROUP = /^(.+)_(\d{4}-\d{2}-\d{2}|none)$/

/** id дня недельного листа; date null - карточки без срока. */
export const dayGroupId = (listId: string, date: string | null): string =>
  `${listId}_${date ?? NO_DATE}`

/** Лист и дата дня из его id; null - это не день (колонка канбана или лист). */
export const dayGroupOf = (groupId: string): { listId: string; date: string | null } | null => {
  const match = DAY_GROUP.exec(groupId)

  if (!match?.[1] || !match[2]) return null
  if (match[2] === NO_DATE) return { listId: match[1], date: null }

  return dayNumber(match[2]) === null ? null : { listId: match[1], date: match[2] }
}

const DAY_TITLE = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

/** Подпись дня: «Thu, Dec 24»; карточки без срока - «No date». */
export const dayTitle = (date: string | null): string =>
  date === null ? 'No date' : DAY_TITLE.format(new Date(`${date}T00:00:00Z`))

const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' })

/** День недели даты: «Thu». */
export const weekdayShort = (date: string): string => WEEKDAY.format(new Date(`${date}T00:00:00Z`))

/** День коротко, без месяца: «Thu 24» - узкой колонке недели. */
export const dayShort = (date: string): string => `${weekdayShort(date)} ${Number(date.slice(8))}`

/** Дата через days дней; не дата - как есть. */
export const shiftDate = (date: string, days: number): string => {
  const day = dayNumber(date)

  return day === null ? date : dateOfDay(day + days)
}

/** Понедельник недели, в которой стоит дата. */
export const mondayOf = (date: string): string => {
  const day = dayNumber(date)

  return day === null ? date : dateOfDay(day - weekdayOf(day) + 1)
}

/** Семь дат недели с понедельника. */
export const weekDates = (monday: string): string[] =>
  Array.from({ length: 7 }, (_, index) => shiftDate(monday, index))

/** Сколько недель от понедельника from до понедельника to (отрицательное - назад). */
export const weeksBetween = (from: string, to: string): number =>
  ((dayNumber(to) ?? 0) - (dayNumber(from) ?? 0)) / 7

const MONTH_DAY = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

/** Неделя словами: «Dec 21 - 27», через границу месяца - «Dec 28 - Jan 3». */
export const weekTitle = (monday: string): string => {
  const sunday = shiftDate(monday, 6)
  const label = (date: string) => MONTH_DAY.format(new Date(`${date}T00:00:00Z`))
  const end =
    monday.slice(0, 7) === sunday.slice(0, 7) ? String(Number(sunday.slice(8))) : label(sunday)

  return `${label(monday)} - ${end}`
}
