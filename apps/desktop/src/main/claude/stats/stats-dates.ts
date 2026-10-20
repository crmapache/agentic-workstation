import { DAY_MS } from './stats.constants'

/**
 * Календарь книги статистики: дни - строками «2026-08-26» по часам этой машины. Строки, а не
 * Date: день книги - день по местному календарю, а Date из строки уехал бы за полночь в
 * любом поясе, кроме своего. Счёт «сколько дней между» - вычитание номеров дней, взятых в
 * полдень UTC, где никакой пояс день не сдвинет.
 */

const pad = (value: number) => String(value).padStart(2, '0')

/** День момента по календарю машины. */
export const localDay = (at: number): string => {
  const date = new Date(at)

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Минута дня момента по часам машины: 0..1439. */
export const minuteOfDay = (at: number): number => {
  const date = new Date(at)

  return date.getHours() * 60 + date.getMinutes()
}

/** Час дня момента по часам машины. */
export const hourOfDay = (at: number): number => new Date(at).getHours()

/** Номер дня с начала эпохи: разница дней - вычитание. */
export const dayNumber = (day: string): number =>
  Math.floor(Date.parse(`${day}T12:00:00Z`) / DAY_MS)

/** День по номеру - обратное к dayNumber. */
export const dayFromNumber = (number: number): string => {
  const date = new Date(number * DAY_MS + DAY_MS / 2)

  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

export const addDays = (day: string, days: number): string => dayFromNumber(dayNumber(day) + days)

/** 0 - понедельник, 6 - воскресенье. */
export const weekday = (day: string): number => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7

/** Похоже ли на день книги: битая строка в файле не должна ронять счёт. */
export const isDay = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(dayNumber(value))
