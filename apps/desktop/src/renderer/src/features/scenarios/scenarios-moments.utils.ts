import type { ClockFormat } from '@shared/clock'
import { clockParts } from '@shared/clock'
import type { LocalFormat } from '@shared/local-format'
import { localFormat } from '@shared/local-format'

import { clockLabel, daysBetween } from '../../lib/dates.utils'

/**
 * Когда прогон начат и кончился - словами таблицы (moments.ts в ACC): сегодня и вчера - часом,
 * раньше - датой с часом. У законченного прогона почти всегда «5/5», а спрашивают, когда ночь
 * кончилась. Час - по формату IDE (ADR 0206).
 */

const DAY_AND_HOUR: Record<ClockFormat, LocalFormat> = {
  '12h': localFormat('en-US', { day: 'numeric', month: 'short', ...clockParts('12h') }),
  '24h': localFormat('en-US', { day: 'numeric', month: 'short', ...clockParts('24h') }),
}

/** Дата цифрами с секундами, как toLocaleString('en'): «10/19/2026, 10:11:31 PM». */
const fullMoment = (format: ClockFormat) =>
  localFormat('en-US', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    ...clockParts(format),
    second: '2-digit',
  })

const FULL_MOMENT: Record<ClockFormat, LocalFormat> = {
  '12h': fullMoment('12h'),
  '24h': fullMoment('24h'),
}

/** Слова для сегодня и вчера - из i18n. */
export type MomentWords = {
  todayAt: (clock: string) => string
  yesterdayAt: (clock: string) => string
}

export const momentLabel = (
  at: number,
  words: MomentWords,
  now: number,
  format: ClockFormat,
): string => {
  const away = daysBetween(now, at)

  if (away === 0) return words.todayAt(clockLabel(at, format))
  if (away === -1) return words.yesterdayAt(clockLabel(at, format))

  return DAY_AND_HOUR[format].format(new Date(at))
}

/** Конец - часом без дня, если день тот же, что у начала. */
export const endedLabel = (
  startedAt: number,
  finishedAt: number,
  words: MomentWords,
  now: number,
  format: ClockFormat,
): string =>
  daysBetween(startedAt, finishedAt) === 0
    ? clockLabel(finishedAt, format)
    : momentLabel(finishedAt, words, now, format)

/** Полная дата и время - «started 10/19/2026, 10:11:31 PM» в шапке прогона. */
export const startedLabel = (at: number, format: ClockFormat): string =>
  FULL_MOMENT[format].format(new Date(at))
