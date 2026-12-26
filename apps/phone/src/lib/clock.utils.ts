import type { ClockFormatWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

/**
 * Час встречи - в формате часов IDE (ADR 0206), который IDE шлёт с календарём: телефон пишет
 * время так же, как окно, - «2:05 PM» или «14:05». Интерфейс английский, и час по-английски, не по
 * языку телефона. Момент - по часам телефона: пояс тот, где человек сейчас.
 */

const LOCALE = 'en-US'

const CLOCK_OPTIONS: Record<ClockFormatWire, Intl.DateTimeFormatOptions> = {
  '12h': { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' },
  '24h': { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
}

/** Час сетки - не момент: пояс ему ни к чему, считается в UTC. */
const HOURS: Record<ClockFormatWire, Intl.DateTimeFormat> = {
  '12h': new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', hourCycle: 'h12', timeZone: 'UTC' }),
  '24h': new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }),
}

/**
 * Час момента: «2:05 PM» или «14:05». Не готовым Intl.DateTimeFormat: тот помнит пояс, в котором его
 * создали, и после перелёта писал бы час по старому (ADR 0293).
 */
export const clockOf = (at: number, format: ClockFormatWire): string =>
  new Date(at).toLocaleTimeString(LOCALE, CLOCK_OPTIONS[format])

/** Час без минут у линии сетки: «2 PM» или «14». */
export const hourOf = (hour: number, format: ClockFormatWire): string =>
  HOURS[format].format(Date.UTC(2026, 0, 1, hour))

/** Отрезок встречи: «9:30 AM - 10:00 AM». */
export const clockRangeOf = (from: number, to: number, format: ClockFormatWire): string =>
  `${clockOf(from, format)} - ${clockOf(to, format)}`
