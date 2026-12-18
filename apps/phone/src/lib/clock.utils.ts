import type { ClockFormatWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

/**
 * Час встречи - в формате часов IDE (ADR 0206), который IDE шлёт с календарём: телефон пишет
 * время так же, как окно, - «2:05 PM» или «14:05». Интерфейс английский, и час по-английски, не по
 * языку телефона. Момент - по часам телефона: пояс тот, где человек сейчас.
 */

const LOCALE = 'en-US'

const CLOCKS: Record<ClockFormatWire, Intl.DateTimeFormat> = {
  '12h': new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }),
  '24h': new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
}

const HOURS: Record<ClockFormatWire, Intl.DateTimeFormat> = {
  '12h': new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', hourCycle: 'h12' }),
  '24h': new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', hourCycle: 'h23' }),
}

/** Час момента: «2:05 PM» или «14:05». */
export const clockOf = (at: number, format: ClockFormatWire): string => CLOCKS[format].format(at)

/** Час без минут у линии сетки: «2 PM» или «14». */
export const hourOf = (hour: number, format: ClockFormatWire): string =>
  HOURS[format].format(new Date(2026, 0, 1, hour))

/** Отрезок встречи: «9:30 AM - 10:00 AM». */
export const clockRangeOf = (from: number, to: number, format: ClockFormatWire): string =>
  `${clockOf(from, format)} - ${clockOf(to, format)}`
