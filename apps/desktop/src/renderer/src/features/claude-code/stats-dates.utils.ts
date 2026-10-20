/**
 * Календарь над строками «2026-08-26», которыми книга зовёт дни. Строки, а не Date: день
 * книги - день по календарю машины, а Date из него уехал бы за полночь. Счёт дней -
 * вычитание номеров, взятых в полдень UTC, где никакой пояс день не сдвинет.
 */

const DAY_MS = 24 * 60 * 60 * 1000

const pad = (value: number) => String(value).padStart(2, '0')

export const dayNumber = (date: string): number =>
  Math.floor(Date.parse(`${date}T12:00:00Z`) / DAY_MS)

export const dayFromNumber = (number: number): string => {
  const date = new Date(number * DAY_MS + DAY_MS / 2)

  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

export const addDays = (date: string, days: number): string => dayFromNumber(dayNumber(date) + days)

/** 0 - понедельник, 6 - воскресенье: строки календаря. */
export const weekday = (date: string): number =>
  (new Date(Date.parse(`${date}T12:00:00Z`)).getUTCDay() + 6) % 7

/** Все дни от первого до последнего включительно. */
export const daysBetween = (from: string, to: string): string[] => {
  const out: string[] = []

  for (let day = dayNumber(from); day <= dayNumber(to); day += 1) out.push(dayFromNumber(day))

  return out
}

/** День момента по календарю этой машины. */
export const dayOf = (at: number): string => {
  const date = new Date(at)

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export const within = (day: string, from: string, to: string): boolean => day >= from && day <= to
