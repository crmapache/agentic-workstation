/**
 * Час для человека - одна функция на окно и главный процесс (уведомления календаря), по формату
 * из настроек IDE (Settings → Appearance, ADR 0206): 12-часовой «2:05 PM» (по умолчанию) или
 * 24-часовой «14:05». Интерфейс английский - и час по-английски, не по языку системы. Время для
 * модели и хранимое «HH:MM» сюда не ходят: это данные, они всегда 24-часовые.
 */

export type ClockFormat = '12h' | '24h'

export const CLOCK_FORMATS: readonly ClockFormat[] = ['12h', '24h']

export const DEFAULT_CLOCK_FORMAT: ClockFormat = '12h'

const LOCALE = 'en-US'

const CYCLE: Record<ClockFormat, 'h12' | 'h23'> = { '12h': 'h12', '24h': 'h23' }

const CLOCKS: Record<ClockFormat, Intl.DateTimeFormat> = {
  '12h': new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }),
  '24h': new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
}

const HOURS: Record<ClockFormat, Intl.DateTimeFormat> = {
  '12h': new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', hourCycle: 'h12' }),
  '24h': new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', hourCycle: 'h23' }),
}

export const isClockFormat = (value: unknown): value is ClockFormat =>
  CLOCK_FORMATS.some((format) => format === value)

/** Параметры Intl для своих сочетаний с часом (день и час): цикл часов по формату. */
export const clockParts = (format: ClockFormat): Intl.DateTimeFormatOptions => ({
  hour: format === '24h' ? '2-digit' : 'numeric',
  minute: '2-digit',
  hourCycle: CYCLE[format],
})

/** Час момента: «2:05 PM» или «14:05». */
export const clockText = (ms: number, format: ClockFormat): string => CLOCKS[format].format(ms)

/** Момент дня из минут от полуночи (расписание, рабочее время); вне суток - к ближнему краю. */
const dayMoment = (minutes: number): Date => {
  const safe = Math.min(Math.max(Math.round(minutes), 0), 24 * 60 - 1)

  return new Date(2026, 0, 1, Math.floor(safe / 60), safe % 60)
}

/** Час из минут от полуночи: «8:30 AM» или «08:30». */
export const minutesClockText = (minutes: number, format: ClockFormat): string =>
  CLOCKS[format].format(dayMoment(minutes))

/** Час без минут - в списке выбора часа: «2 PM» или «14». */
export const hourText = (hour: number, format: ClockFormat): string =>
  HOURS[format].format(dayMoment(hour * 60))
