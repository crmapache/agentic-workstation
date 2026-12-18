/**
 * Дни по часам телефона: календарь и сроки задач (ADR 0232). День - строка «YYYY-MM-DD», как срок
 * карточки и событие на весь день: их сравнивают строкой, пояс не важен. Полночь - местная, сутки
 * при переводе часов бывают 23 и 25 часов, поэтому дни считаются календарём, а не по 24 часа.
 */

const pad = (part: number): string => String(part).padStart(2, '0')

/** День момента по часам телефона. */
export const isoDayOf = (at: Date | number): string => {
  const date = new Date(at)

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Местная полночь дня «YYYY-MM-DD», мс. */
export const midnightOf = (day: string): number => {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)

  return new Date(year, month - 1, date).getTime()
}

/** День через days дней (назад - отрицательным). */
export const addDays = (day: string, days: number): string => {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)

  return isoDayOf(new Date(year, month - 1, date + days))
}

/** Сколько дней от from до to: завтра - 1, вчера - -1. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((midnightOf(to) - midnightOf(from)) / (24 * 60 * 60 * 1000))

/** Понедельник недели дня: неделя - с понедельника, как сетка окна IDE. */
export const mondayOf = (day: string): string => {
  const weekday = (new Date(midnightOf(day)).getDay() + 6) % 7

  return addDays(day, -weekday)
}

/** Семь дней недели с понедельника. */
export const weekOf = (day: string): string[] => {
  const monday = mondayOf(day)

  return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
}

/** Настоящий ли это день: «2026-02-30» в адресе - не день. */
export const isRealDay = (day: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) && isoDayOf(midnightOf(day)) === day

const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short' })

const DAY_MONTH = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

const MONTH_DAY = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' })

/** «Mon» - день недели над числом. */
export const weekdayText = (day: string): string => WEEKDAY.format(midnightOf(day))

/** «Fri, Dec 18» - день в заголовке и в карточке встречи. */
export const dayText = (day: string): string => DAY_MONTH.format(midnightOf(day))

/** «Dec 18» - срок задачи дальше недели. */
export const monthDayText = (day: string): string => MONTH_DAY.format(midnightOf(day))

/** Число дня месяца: «18». */
export const dayNumber = (day: string): number => new Date(midnightOf(day)).getDate()
