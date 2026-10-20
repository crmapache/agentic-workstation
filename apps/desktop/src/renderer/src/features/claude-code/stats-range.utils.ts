import type { StatsDay, StatsView } from '@shared/claude-stats'

import { within, addDays, dayNumber, daysBetween } from './stats-dates.utils'
import { DOT_DAYS, TOOL_ROWS, RANGE_DAYS, PROJECT_ROWS } from './stats.constants'
import type { RangeKey, StatsRange } from './stats.types'

/**
 * Арифметика вкладки над днями книги: плитки и списки для выбранного диапазона. Дни - машины
 * (все проекты вместе), по проектам считаются только «куда ушли часы». Чистые функции:
 * диапазон переключается без похода в главный процесс.
 */

/** Первый день, о котором что-то записано, - откуда начинается «всё время». */
export const firstRecordedDay = (view: StatsView): string | null => {
  const days = [
    ...view.days.map((day) => day.date),
    ...view.projects.flatMap((project) => Object.keys(project.minutes)),
  ].sort()

  return days[0] ?? null
}

export const rangeOf = (view: StatsView, key: RangeKey): StatsRange => {
  const to = view.today

  if (key !== 'all') {
    return { key, from: addDays(to, -(RANGE_DAYS[key] - 1)), to, days: RANGE_DAYS[key] }
  }

  const first = firstRecordedDay(view) ?? to
  const from = first < to ? first : to

  return { key, from, to, days: dayNumber(to) - dayNumber(from) + 1 }
}

const sum = (days: readonly StatsDay[], pick: (day: StatsDay) => number) =>
  days.reduce((total, day) => total + pick(day), 0)

const most = (days: readonly StatsDay[], pick: (day: StatsDay) => number) =>
  days.reduce((best, day) => Math.max(best, pick(day)), 0)

const isActive = (day: StatsDay) => day.minutes > 0 || day.turns > 0 || day.prompts > 0

/** Дни внутри диапазона. */
export const daysIn = (view: StatsView, range: StatsRange): StatsDay[] =>
  view.days.filter((day) => within(day.date, range.from, range.to))

/**
 * Время в панели: минуты диапазона и разница с отрезком той же длины до него, минуты на
 * календарный день и в скольких проектах они прошли (числом, а не суммой: минуты проектов
 * перекрываются, когда два агента идут сразу).
 */
export const timeTile = (view: StatsView, range: StatsRange) => {
  const minutes = sum(daysIn(view, range), (day) => day.minutes)
  const previousTo = addDays(range.from, -1)
  const previousFrom = addDays(previousTo, -(range.days - 1))
  const previous = sum(
    view.days.filter((day) => within(day.date, previousFrom, previousTo)),
    (day) => day.minutes,
  )
  const projects = view.projects.filter((project) =>
    Object.entries(project.minutes).some(
      ([day, value]) => value > 0 && within(day, range.from, range.to),
    ),
  ).length

  return {
    minutes,
    delta: range.key === 'all' ? null : minutes - previous,
    perDay: minutes / Math.max(1, range.days),
    projects,
  }
}

/** Самый длинный ряд дней подряд. */
export const bestStreak = (dates: readonly string[]): number => {
  let best = 0
  let run = 0
  let previous: number | null = null

  for (const number of dates.map(dayNumber).sort((left, right) => left - right)) {
    run = previous !== null && number === previous + 1 ? run + 1 : 1
    best = Math.max(best, run)
    previous = number
  }

  return best
}

/** Ряд, доходящий до сегодня (или вчера: сегодня могли ещё не начать); иначе ноль. */
export const currentStreak = (dates: readonly string[], today: string): number => {
  const set = new Set(dates)
  let cursor = set.has(today) ? today : addDays(today, -1)
  let run = 0

  while (set.has(cursor)) {
    run += 1
    cursor = addDays(cursor, -1)
  }

  return run
}

/** Рабочие дни диапазона, серия, лучшая серия и точки последних двух недель. */
export const daysTile = (view: StatsView, range: StatsRange) => {
  const active = view.days.filter(isActive).map((day) => day.date)
  const activeSet = new Set(active)

  return {
    active: active.filter((date) => within(date, range.from, range.to)).length,
    total: range.days,
    streak: currentStreak(active, view.today),
    best: bestStreak(active),
    dots: daysBetween(addDays(view.today, -(DOT_DAYS - 1)), view.today).map((date) => ({
      date,
      active: activeSet.has(date),
    })),
  }
}

/** Что получилось: ответы, разговоры, тронутые файлы, форки. */
export const outputTile = (view: StatsView, range: StatsRange) => {
  const days = daysIn(view, range)

  return {
    turns: sum(days, (day) => day.turns),
    sessions: sum(days, (day) => day.sessions),
    filesTouched: sum(days, (day) => day.filesTouched),
    forks: sum(days, (day) => day.forks),
  }
}

/** Строки правок: добавлено, убрано, файлы, отказанные правки, самая большая. */
export const filesTile = (view: StatsView, range: StatsRange) => {
  const days = daysIn(view, range)

  return {
    added: sum(days, (day) => day.linesAdded),
    removed: sum(days, (day) => day.linesRemoved),
    touched: sum(days, (day) => day.filesTouched),
    refused: sum(days, (day) => day.editsRefused),
    biggest: most(days, (day) => day.biggestEdit),
  }
}

/** Разговоры, ходы, средний ход, самый долгий разговор, форки и модели долями. */
export const factsTile = (view: StatsView, range: StatsRange) => {
  const days = daysIn(view, range)
  const turns = sum(days, (day) => day.turns)
  const byModel = new Map<string, number>()

  for (const day of days) {
    for (const [name, count] of Object.entries(day.models)) {
      byModel.set(name, (byModel.get(name) ?? 0) + count)
    }
  }

  const modelTurns = [...byModel.values()].reduce((total, count) => total + count, 0)

  return {
    sessions: sum(days, (day) => day.sessions),
    turns,
    averageTurnMs: turns > 0 ? sum(days, (day) => day.turnMillis) / turns : null,
    longestSessionMinutes: most(days, (day) => day.longestSession),
    forks: sum(days, (day) => day.forks),
    deepestChain: most(days, (day) => day.maxDepth),
    models: [...byModel.entries()]
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .map(([name, count]) => ({
        name,
        turns: count,
        share: modelTurns > 0 ? count / modelTurns : 0,
      })),
    cost: sum(days, (day) => day.cost),
  }
}

/** Чем занимался агент: инструменты по числу вызовов, доля - от самого частого. */
export const toolRows = (view: StatsView, range: StatsRange, limit = TOOL_ROWS) => {
  const counts = new Map<string, number>()

  for (const day of daysIn(view, range)) {
    for (const [name, count] of Object.entries(day.tools)) {
      counts.set(name, (counts.get(name) ?? 0) + count)
    }
  }

  const rows = [...counts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, limit)
  const top = rows[0]?.[1] ?? 0

  return rows.map(([name, count]) => ({ name, count, share: top > 0 ? count / top : 0 }))
}

/**
 * Куда ушли часы: проекты по своим минутам. Единственное место, где день делится по
 * проектам, - строки законно складываются в больше, чем длится день.
 */
export const projectRows = (view: StatsView, range: StatsRange, limit = PROJECT_ROWS) => {
  const rows = view.projects
    .map((project) => ({
      key: project.key,
      name: project.name,
      minutes: Object.entries(project.minutes)
        .filter(([day]) => within(day, range.from, range.to))
        .reduce((total, [, minutes]) => total + minutes, 0),
      current: project.key === view.projectKey,
    }))
    .filter((row) => row.minutes > 0)
    .sort((left, right) => right.minutes - left.minutes || left.name.localeCompare(right.name))
    .slice(0, limit)
  const top = rows[0]?.minutes ?? 0

  return rows.map((row) => ({ ...row, share: top > 0 ? row.minutes / top : 0 }))
}
