import type { StatsDay, StatsView } from '@shared/claude-stats'

import { within, addDays, weekday, daysBetween } from './stats-dates.utils'
import { daysIn } from './stats-range.utils'
import { HEAT_WEEKS, HEAT_WEEKS_MAX } from './stats.constants'
import type { StatsRange } from './stats.types'

/** День с наибольшей цифрой (первый из равных); null - всё по нулям. */
const topOf = (dates: readonly string[], values: readonly number[]) => {
  let top: { date: string; value: number } | null = null

  for (const [index, date] of dates.entries()) {
    const value = values[index] ?? 0

    if (value > 0 && (top === null || value > top.value)) top = { date, value }
  }

  return top
}

/** Часы в панели по дням диапазона, самый длинный день и среднее на календарный день. */
export const hoursSeries = (view: StatsView, range: StatsRange) => {
  const dates = daysBetween(range.from, range.to)
  const byDate = new Map(view.days.map((day) => [day.date, day.minutes]))
  const minutes = dates.map((date) => byDate.get(date) ?? 0)

  return {
    dates,
    hours: minutes.map((value) => value / 60),
    longest: topOf(dates, minutes),
    average: minutes.reduce((total, value) => total + value, 0) / Math.max(1, dates.length),
  }
}

/** Токены одного дня, все часы вместе. */
const tokensOn = (view: StatsView, date: string): number =>
  (view.tokens[date] ?? []).reduce((total, value) => total + value, 0)

/**
 * Токены по дням диапазона. Среднее - с первого дня, который знают транскрипты, а не со
 * всего диапазона: день до них - не день без токенов, а стёртый CLI транскрипт, и «всё
 * время» занижало бы среднее в разы. Внутри известного отрезка ноль - честный выходной.
 */
export const tokenSeries = (view: StatsView, range: StatsRange) => {
  const dates = daysBetween(range.from, range.to)
  const tokens = dates.map((date) => tokensOn(view, date))
  const firstKnown = Object.keys(view.tokens)
    .filter((date) => tokensOn(view, date) > 0)
    .sort()[0]
  const known = firstKnown === undefined ? [] : dates.filter((date) => date >= firstKnown)
  const [from] = known

  return {
    dates,
    tokens,
    total: tokens.reduce((total, value) => total + value, 0),
    busiest: topOf(dates, tokens),
    average:
      from === undefined
        ? null
        : {
            tokens: known.reduce((total, date) => total + tokensOn(view, date), 0) / known.length,
            from,
            days: known.length,
          },
  }
}

/** Отдельные часы дня (24, полночь первой) и самый занятый из них. */
const peakOf = (hours: readonly number[]) => {
  const top = Math.max(0, ...hours)
  const peaks = top > 0 ? hours.flatMap((value, hour) => (value === top ? [hour] : [])) : []
  const worked = hours.flatMap((value, hour) => (value > 0 ? [hour] : []))

  return { top, peaks, first: worked[0] ?? null, last: worked.at(-1) ?? null }
}

const addHours = (into: number[], from: readonly number[]) =>
  from.forEach((value, hour) => {
    if (hour < 24) into[hour] = (into[hour] ?? 0) + value
  })

/**
 * Минуты по часам дня, сложенные по дням диапазона, - то, что показывает карточка часов на
 * одном дне: линия в одну точку ничего не говорит, а часы дня говорят, когда шла работа.
 * Рекорд часа делят часто (час целиком - шестьдесят минут, шестьдесят первой нет), поэтому
 * горят все часы, что до него дотянулись.
 */
export const dayHours = (view: StatsView, range: StatsRange) => {
  const hours = Array.from({ length: 24 }, () => 0)

  for (const day of daysIn(view, range)) addHours(hours, day.hours)

  return { hours, minutes: hours.reduce((total, value) => total + value, 0), ...peakOf(hours) }
}

/** Токены по часам дня, сложенные по дням диапазона. */
export const dayTokens = (view: StatsView, range: StatsRange) => {
  const hours = Array.from({ length: 24 }, () => 0)

  for (const date of daysBetween(range.from, range.to)) addHours(hours, view.tokens[date] ?? [])

  return { hours, total: hours.reduce((total, value) => total + value, 0), ...peakOf(hours) }
}

/** Ступень ячейки календаря: 0 - тихо, 4 - самая занятая четверть. */
export const heatLevel = (minutes: number, busiest: number): number => {
  if (minutes <= 0 || busiest <= 0) return 0

  return Math.min(4, Math.max(1, Math.ceil((minutes / busiest) * 4)))
}

/**
 * Календарь: столбец - неделя (понедельник сверху), новейшая неделя кончается ближайшим
 * воскресеньем, и сегодня всегда в последнем столбце. Недели - новые первыми.
 */
export const heatMap = (view: StatsView, weeks = HEAT_WEEKS) => {
  const columns = Math.min(HEAT_WEEKS_MAX, Math.max(1, Math.round(weeks)))
  const byDate = new Map(view.days.map((day) => [day.date, day.minutes]))
  const end = addDays(view.today, 6 - weekday(view.today))
  const start = addDays(end, -(columns * 7 - 1))
  const busiest = Math.max(
    0,
    ...view.days.filter((day) => within(day.date, start, view.today)).map((day) => day.minutes),
  )
  const cells = daysBetween(start, end).map((date) => {
    const minutes = byDate.get(date) ?? 0

    return { date, minutes, level: heatLevel(minutes, busiest), ahead: date > view.today }
  })
  const grid: (typeof cells)[] = []

  for (let index = 0; index < cells.length; index += 7) grid.push(cells.slice(index, index + 7))

  return grid.reverse()
}

/**
 * Ряд из width соседних ячеек, где больше всего, с обрезанными тихими краями: «Tue-Thu», а
 * не «Mon-Thu», когда понедельник тихий. wrap - часы идут по кругу через полночь.
 */
const bestRun = (values: readonly number[], width: number, wrap: boolean) => {
  const size = values.length
  const at = (index: number) => values[index % size] ?? 0
  let best = { start: 0, length: 1, total: -1 }

  for (let start = 0; start < size; start += 1) {
    const length = wrap ? width : Math.min(width, size - start)
    let total = 0

    for (let offset = 0; offset < length; offset += 1) total += at(start + offset)

    if (total > best.total) best = { start, length, total }
  }

  let { start, length } = best
  const peak = Math.max(...Array.from({ length }, (_, offset) => at(start + offset)))

  while (length > 1 && at(start) < peak * 0.2) {
    start += 1
    length -= 1
  }

  while (length > 1 && at(start + length - 1) < peak * 0.2) length -= 1

  return { start: start % size, length }
}

/**
 * Когда приходится работа: три соседних дня недели и три часа, где больше всего минут.
 * null - работы ещё не было.
 */
export const workRuns = (days: readonly StatsDay[]) => {
  const byWeekday = Array.from({ length: 7 }, () => 0)
  const byHour = Array.from({ length: 24 }, () => 0)
  let total = 0

  for (const day of days) {
    if (day.minutes <= 0) continue

    total += day.minutes
    byWeekday[weekday(day.date)] = (byWeekday[weekday(day.date)] ?? 0) + day.minutes
    addHours(byHour, day.hours)
  }

  if (total === 0) return null

  return { days: bestRun(byWeekday, 3, false), hours: bestRun(byHour, 3, true) }
}
