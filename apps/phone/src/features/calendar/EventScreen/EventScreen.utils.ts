import type { TFunction } from 'i18next'

import type {
  ClockFormatWire,
  CalendarMeetingWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import { clockRangeOf } from '../../../lib/clock.utils'
import { addDays, dayText, isoDayOf } from '../../../lib/days.utils'

const MINUTE_MS = 60_000

/** Длина встречи: «30 min», «1 h», «1 h 15 min». */
export const durationOf = (t: TFunction, ms: number): string => {
  const minutes = Math.round(ms / MINUTE_MS)
  const hours = Math.floor(minutes / 60)

  if (hours === 0) return t('calendar.minutes', { count: minutes })
  if (minutes % 60 === 0) return t('calendar.hours', { count: hours })

  return t('calendar.hoursMinutes', { hours, minutes: minutes % 60 })
}

/**
 * Когда встреча: на весь день - датами (последний день включён), со временем - день, отрезок и
 * длина; день - по часам телефона.
 */
export const whenOf = (
  t: TFunction,
  meeting: CalendarMeetingWire,
  clock: ClockFormatWire,
): string => {
  if (meeting.allDay) {
    const last = addDays(meeting.allDay.to, -1)

    return last === meeting.allDay.from
      ? dayText(meeting.allDay.from)
      : `${dayText(meeting.allDay.from)} - ${dayText(last)}`
  }

  return [
    dayText(isoDayOf(meeting.start)),
    clockRangeOf(meeting.start, meeting.end, clock),
    durationOf(t, meeting.end - meeting.start),
  ].join(' · ')
}

/** Дальше суток отсчёт не нужен: день встречи и так написан, а «in 73 h» читать тяжело. */
const COUNTDOWN_MS = 24 * 60 * MINUTE_MS

/**
 * Через сколько начнётся: «in 45 min», «in 2 h 10 min»; null - уже идёт, прошла или дальше суток.
 * Последнюю минуту - «in 1 min», а не «in 0 min».
 */
export const startsInOf = (
  t: TFunction,
  meeting: CalendarMeetingWire,
  now: number,
): string | null =>
  meeting.allDay === null && meeting.start > now && meeting.start - now <= COUNTDOWN_MS
    ? t('calendar.startsIn', { time: durationOf(t, Math.max(MINUTE_MS, meeting.start - now)) })
    : null
