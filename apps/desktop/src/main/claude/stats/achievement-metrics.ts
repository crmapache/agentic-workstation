import type { DayRecord } from './day-record'
import { isActiveDay } from './day-record'
import type { StatsBook } from './stats-book'
import { addDays, weekday, localDay, dayNumber } from './stats-dates'
import { AWAY_DAYS, HOLIDAYS_TO, HOLIDAYS_FROM, BUILT_IN_COMMANDS } from './stats.constants'

/** Имена цифр, которыми меряются ачивки. */
const METRIC_NAMES = [
  'bestStreak',
  'activeDays',
  'weekendDays',
  'earlyPrompts',
  'latePrompts',
  'fullWeeks',
  'returns',
  'sessions',
  'daysSinceFirst',
  'holidayDaysOff',
  'minutes',
  'longestStretch',
  'longestSession',
  'longestDay',
  'maxTurnsInHour',
  'quickTurns',
  'longTurns',
  'edits',
  'linesAdded',
  'linesRemoved',
  'biggestEdit',
  'singleLineEdits',
  'maxFilesInTurn',
  'testTurns',
  'editsRefused',
  'reads',
  'searches',
  'commands',
  'writes',
  'todosDone',
  'plansApproved',
  'mcpConnected',
  'plugins',
  'slashCommands',
  'attachments',
  'forks',
  'maxForksInTree',
  'maxDepth',
  'quotes',
  'historian',
  'devicesPaired',
  'phonePrompts',
  'watched',
  'ranOutFiveHour',
  'thanks',
] as const

/** Цифры, которыми меряются ачивки, - по всем проектам сразу: человек один. */
export type AchievementMetrics = Record<(typeof METRIC_NAMES)[number], number>

/** Самый длинный ряд календарных дней подряд. */
export const bestStreak = (days: readonly string[]): number => {
  let best = 0
  let run = 0
  let previous: number | null = null

  for (const number of days.map(dayNumber).sort((left, right) => left - right)) {
    run = previous !== null && number === previous + 1 ? run + 1 : 1
    best = Math.max(best, run)
    previous = number
  }

  return best
}

/** Недели с понедельника по воскресенье, где рабочие все семь дней. */
export const fullWeeks = (days: readonly string[]): number => {
  const byWeek = new Map<number, Set<string>>()

  for (const day of days) {
    const monday = dayNumber(day) - weekday(day)

    byWeek.set(monday, (byWeek.get(monday) ?? new Set()).add(day))
  }

  return [...byWeek.values()].filter((week) => week.size === 7).length
}

/** Сколько раз человек вернулся после недели и больше без единой отметки. */
export const returns = (days: readonly string[]): number => {
  const sorted = days.map(dayNumber).sort((left, right) => left - right)

  return sorted.filter((number, index) => {
    const previous = sorted[index - 1]

    return previous !== undefined && number - previous - 1 >= AWAY_DAYS
  }).length
}

/**
 * Тихие дни праздников (24 декабря - 1 января), уже прошедшие с начала счёта. День должен
 * кончиться (сегодня ещё могут поработать), быть после начала счёта (книга, заведённая в
 * марте, о прошлом декабре не знает) и быть тихим во всех проектах сразу. Счёт идёт через
 * годы: девять дней этой зимы и девять следующей - восемнадцать.
 */
export const holidayDaysOff = (
  active: ReadonlySet<string>,
  since: string | null,
  today: string,
) => {
  if (since === null) return 0

  let count = 0
  const pad = (value: number) => String(value).padStart(2, '0')

  for (let year = Number(since.slice(0, 4)) - 1; year <= Number(today.slice(0, 4)); year += 1) {
    let day = `${year}-${pad(HOLIDAYS_FROM.month)}-${pad(HOLIDAYS_FROM.day)}`
    const end = `${year + 1}-${pad(HOLIDAYS_TO.month)}-${pad(HOLIDAYS_TO.day)}`

    while (day <= end) {
      if (day >= since && day < today && !active.has(day)) count += 1

      day = addDays(day, 1)
    }
  }

  return count
}

const zeroMetrics = (): AchievementMetrics =>
  Object.fromEntries(METRIC_NAMES.map((name) => [name, 0])) as AchievementMetrics

/** Что из дня идёт в сумму, а что - в наибольшее. */
const SUMMED = [
  'earlyPrompts',
  'latePrompts',
  'sessions',
  'quickTurns',
  'longTurns',
  'edits',
  'linesAdded',
  'linesRemoved',
  'singleLineEdits',
  'testTurns',
  'editsRefused',
  'todosDone',
  'plansApproved',
  'attachments',
  'forks',
  'quotes',
  'historian',
  'phonePrompts',
  'watched',
] as const

const HIGHEST = [
  'longestStretch',
  'longestSession',
  'maxTurnsInHour',
  'biggestEdit',
  'maxFilesInTurn',
  'mcpConnected',
  'plugins',
  'maxForksInTree',
  'maxDepth',
] as const

const tool = (day: DayRecord, name: string) => day.tools[name] ?? 0

/** Цифры ачивок из дней машины (дни всех проектов, свёрнутые по дате). */
export const metricsOf = (
  book: StatsBook,
  days: ReadonlyMap<string, DayRecord>,
  today: string,
): AchievementMetrics => {
  const metrics = zeroMetrics()
  const active: string[] = []
  const slash = new Set<string>()
  const thanks = new Set<string>()

  for (const [date, day] of days) {
    if (isActiveDay(day)) active.push(date)

    for (const field of SUMMED) metrics[field] += day[field]
    for (const field of HIGHEST) metrics[field] = Math.max(metrics[field], day[field])

    const minutes = day.minutes.count()

    metrics.minutes += minutes
    metrics.longestDay = Math.max(metrics.longestDay, minutes)
    metrics.reads += tool(day, 'Read')
    metrics.searches += tool(day, 'Grep') + tool(day, 'Glob')
    metrics.commands += tool(day, 'Bash')
    metrics.writes += tool(day, 'Write')
    metrics.ranOutFiveHour += day.ranOutWindows.size

    for (const command of day.slash) if (BUILT_IN_COMMANDS.has(command)) slash.add(command)
    for (const way of day.thanksWays) thanks.add(way)
  }

  const sorted = [...active].sort()
  const first = sorted[0]

  metrics.slashCommands = slash.size
  // Способы, а не нажатия: одно и то же дважды - спасибо один раз.
  metrics.thanks = thanks.size
  metrics.devicesPaired = book.devicesPaired
  metrics.activeDays = sorted.length
  metrics.weekendDays = sorted.filter((day) => weekday(day) >= 5).length
  metrics.bestStreak = bestStreak(sorted)
  metrics.fullWeeks = fullWeeks(sorted)
  metrics.returns = returns(sorted)
  metrics.daysSinceFirst = first ? Math.max(0, dayNumber(today) - dayNumber(first) + 1) : 0
  metrics.holidayDaysOff = holidayDaysOff(
    new Set(sorted),
    book.since > 0 ? localDay(book.since) : null,
    today,
  )

  return metrics
}
