import type { TFunction } from 'i18next'

import type { StatsDay } from '@shared/claude-stats'

import { clock, duration, shortDate, tokenMillions } from '../stats-format.utils'
import { workRuns } from '../stats-series.utils'
import { WEEKDAYS, NAMED_PEAKS } from '../stats.constants'
import type { Overview } from './StatsOverview.types'

/** «09:00, 10:00 and 13:00» - список, который читают фразой. */
export const listOf = (items: readonly string[], t: TFunction): string =>
  items.length <= 1
    ? (items[0] ?? '')
    : t('claudeCode.stats.hours.and', { list: items.slice(0, -1).join(', '), last: items.at(-1) })

/**
 * Что под цифрой времени: «busiest hour 08:00 · across 4 projects». Проекты - числом, а не
 * суммой минут: их минуты перекрываются, когда два агента идут сразу.
 */
export const timeFoot = ({ time, dayHours, oneDay }: Overview, t: TFunction): string => {
  if (time.minutes === 0) {
    return t(oneDay ? 'claudeCode.stats.tiles.nothingToday' : 'claudeCode.stats.tiles.nothingRange')
  }

  // Рекорд часа делят часто: назвать первый из нескольких - сказать, что час был один.
  const when = !oneDay
    ? t('claudeCode.stats.tiles.perDay', { value: duration(time.perDay) })
    : dayHours.peaks.length > 1
      ? t('claudeCode.stats.tiles.tiedHours', {
          count: dayHours.peaks.length,
          value: duration(dayHours.top),
        })
      : dayHours.peaks[0] !== undefined
        ? t('claudeCode.stats.tiles.busiestHour', { hour: clock(dayHours.peaks[0]) })
        : t('claudeCode.stats.tiles.unmarked')
  const where = t('claudeCode.stats.tiles.where', { count: Math.max(1, time.projects) })

  return t('claudeCode.stats.tiles.foot', { when, where })
}

/** «09:00 to 23:00 · busiest 09:00, 15:00 and 22:00 with 1h 00m each». */
export const dayNote = ({ dayHours }: Overview, t: TFunction): string => {
  const { first, last, peaks, top } = dayHours

  if (first === null || last === null || peaks.length === 0) {
    return t('claudeCode.stats.hours.nothingToday')
  }

  const value = duration(top)
  const busiest =
    peaks.length > NAMED_PEAKS
      ? t('claudeCode.stats.hours.busiestCounted', { count: peaks.length, value })
      : t(
          peaks.length > 1
            ? 'claudeCode.stats.hours.busiestEach'
            : 'claudeCode.stats.hours.busiest',
          {
            hours: listOf(peaks.map(clock), t),
            value,
          },
        )

  return t('claudeCode.stats.hours.todayNote', {
    from: clock(first),
    to: clock(last + 1),
    top: busiest,
  })
}

/** Час под рукой: «09:00 · 1h 00m · busiest hour of the day» - горящий столбик объясняет себя. */
export const hourTip = (hour: number, minutes: number, peaks: readonly number[], t: TFunction) => {
  if (minutes === 0) return t('claudeCode.stats.hours.tipQuiet', { hour: clock(hour) })

  const words = !peaks.includes(hour) ? 'tip' : peaks.length > 1 ? 'tipAmong' : 'tipPeak'

  return t(`claudeCode.stats.hours.${words}`, { hour: clock(hour), value: duration(minutes) })
}

/** «2 207M so far · busiest 14:00 with 412M»; пока транскрипты читаются - «считаю». */
export const dayTokensNote = ({ dayTokens }: Overview, reading: boolean, t: TFunction) => {
  const [peak] = dayTokens.peaks

  if (peak === undefined) {
    return t(reading ? 'claudeCode.stats.tokens.counting' : 'claudeCode.stats.tokens.noneToday')
  }

  return t('claudeCode.stats.tokens.todayNote', {
    total: tokenMillions(dayTokens.total),
    hour: clock(peak),
    value: tokenMillions(dayTokens.top),
  })
}

export const tokenHourTip = (
  hour: number,
  spent: number,
  peaks: readonly number[],
  t: TFunction,
) =>
  spent === 0
    ? t('claudeCode.stats.tokens.tipQuiet', { hour: clock(hour) })
    : t(peaks[0] === hour ? 'claudeCode.stats.tokens.tipPeak' : 'claudeCode.stats.tokens.tip', {
        hour: clock(hour),
        value: tokenMillions(spent),
      })

/** «12 403M in all · busiest day 3 162M on Oct 15». */
export const tokensNote = ({ tokens }: Overview, reading: boolean, t: TFunction): string => {
  if (!tokens.busiest) {
    return t(reading ? 'claudeCode.stats.tokens.counting' : 'claudeCode.stats.tokens.noneRange')
  }

  return t('claudeCode.stats.tokens.note', {
    total: tokenMillions(tokens.total),
    value: tokenMillions(tokens.busiest.value),
    date: shortDate(tokens.busiest.date),
  })
}

/**
 * С каких дней среднее токенов, если не со всего диапазона: день до транскриптов - не
 * день без токенов. Весь диапазон - пояснять нечего.
 */
export const averageBasis = ({ tokens, range }: Overview, t: TFunction): string | null =>
  tokens.average && tokens.average.from > range.from
    ? t('claudeCode.stats.tokens.basis', {
        count: tokens.average.days,
        date: shortDate(tokens.average.from),
      })
    : null

/** «Most of your work lands Tue-Thu, between 10:00 and 13:00.» */
export const workSentence = (days: readonly StatsDay[], t: TFunction): string => {
  const runs = workRuns(days)

  if (!runs) return t('claudeCode.stats.calendar.empty')

  const first = WEEKDAYS[runs.days.start] ?? ''
  const last = WEEKDAYS[(runs.days.start + runs.days.length - 1) % 7] ?? ''

  return t('claudeCode.stats.calendar.sentence', {
    days: runs.days.length === 1 ? first : `${first}-${last}`,
    from: clock(runs.hours.start),
    to: clock(runs.hours.start + runs.hours.length),
  })
}
