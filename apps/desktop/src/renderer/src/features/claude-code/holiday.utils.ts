import { HOLIDAY_TO, DAY_SLACK_MS, HOLIDAY_FROM } from './holiday.constants'
import type { HolidayOverride } from './holiday.types'

/** Попадает ли момент в праздничное окно по местному календарю (24 декабря - 3 января). */
export const isHolidaySeason = (now: Date): boolean => {
  const month = now.getMonth() + 1
  const day = now.getDate()

  if (month === HOLIDAY_FROM.month) return day >= HOLIDAY_FROM.day
  if (month === HOLIDAY_TO.month) return day <= HOLIDAY_TO.day

  return false
}

/**
 * Наряжена ли панель при таком переключателе: сначала он, иначе календарь. Ключ -
 * параметром, а не константой: у константы компилятор сузил бы тип до одного значения.
 */
export const holidayUnder = (override: HolidayOverride, now: Date): boolean => {
  if (override === 'on') return true
  if (override === 'off') return false

  return isHolidaySeason(now)
}

/** Сколько до смены суток с запасом: открытая неделями панель встретит 24-е наряженной. */
export const msUntilNextDay = (now: Date): number => {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)

  return midnight.getTime() - now.getTime() + DAY_SLACK_MS
}
