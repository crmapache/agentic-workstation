import type { StatsDay, StatsView, StatsProject } from '@shared/claude-stats'
import { STATS_MAX_FIELDS, STATS_SUM_FIELDS } from '@shared/claude-stats'

import type { DayRecord } from './day-record'
import { tokensByDay } from './stats-book'
import { localDay } from './stats-dates'
import type { StatsLedger } from './stats-ledger'

const dayView = (date: string, day: DayRecord): StatsDay => {
  const view = {
    date,
    minutes: day.minutes.count(),
    hours: day.minutes.hours(),
    filesTouched: day.files.size,
    ranOutFiveHour: day.ranOutWindows.size,
    cost: day.cost,
    tools: { ...day.tools },
    models: { ...day.models },
  } as StatsDay

  for (const field of [...STATS_SUM_FIELDS, ...STATS_MAX_FIELDS]) view[field] = day[field]

  return view
}

/**
 * Что получает вкладка: дни машины целиком (все проекты вместе), минуты каждого проекта по
 * дням (единственное место, где день делится по проектам, - «куда ушли часы»; их строки
 * законно складываются в больше, чем длится день), токены по дням и ачивки. Путей нет:
 * проект - имя и непрозрачный ключ.
 */
export const buildStatsView = (
  ledger: StatsLedger,
  projectKey: string,
  tokensReading: boolean,
  now = Date.now(),
): StatsView => {
  const today = localDay(now)
  // До чтения книги: оценка записывает моменты новых тиров, вкладка видит их сразу.
  const achievements = ledger.achievements(today)

  return ledger.read((book) => {
    const projects: StatsProject[] = [...book.projects].map(([key, project]) => ({
      key,
      name: project.name,
      minutes: Object.fromEntries(
        [...project.days]
          .map(([day, record]): [string, number] => [day, record.minutes.count()])
          .filter(([, minutes]) => minutes > 0),
      ),
    }))

    return {
      today,
      since: book.since,
      projectKey,
      projects,
      days: [...ledger.days()].map(([date, day]) => dayView(date, day)),
      tokens: Object.fromEntries(tokensByDay(book)),
      tokensReading,
      achievements,
    }
  })
}
