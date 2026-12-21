import type { TFunction } from 'i18next'

import type { ClockFormatWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import type {
  TaskScheduleWire,
  TaskRunSummaryWire,
} from '@agentic-workstation/remote-protocol/task-wire-types'

import { clockOf } from '../../lib/clock.utils'
import {
  LAST_MONTH_DAY,
  MINUTES_IN_HOUR,
  OPEN_RUN_STATES,
  RESUMABLE_FAILURES,
} from './jobs.constants'

/** Минуты от полуночи часами IDE: «9:00 AM» или «09:00». */
export const minutesClock = (minutes: number, clock: ClockFormatWire): string =>
  clockOf(new Date(2026, 0, 1, 0, minutes).getTime(), clock)

/** Дни недели словами: будни, выходные или список «Mon, Wed». */
const daysKind = (days: readonly number[]): 'all' | 'weekdays' | 'weekend' | 'list' => {
  const set = [...new Set(days)].sort()

  if (set.length === 0 || set.length === 7) return 'all'
  if (set.join() === '1,2,3,4,5') return 'weekdays'
  if (set.join() === '6,7') return 'weekend'

  return 'list'
}

const dayList = (t: TFunction, days: readonly number[]): string =>
  [...new Set(days)]
    .sort()
    .map((day) => t(`jobs.days.${day}`))
    .join(', ')

const stepText = (t: TFunction, every: number): string =>
  every < MINUTES_IN_HOUR
    ? t('jobs.schedule.steps.minutes', { count: every })
    : t('jobs.schedule.steps.hours', { count: every / MINUTES_IN_HOUR })

/** Шаг в окнах времени по дням недели (ADR 0219): «Every 30 min, 9:00-18:00 on weekdays». */
const intervalText = (t: TFunction, schedule: TaskScheduleWire, clock: ClockFormatWire) => {
  const step = stepText(t, schedule.every)
  const hours = schedule.windows
    .map(({ from, to }) => `${minutesClock(from, clock)}-${minutesClock(to, clock)}`)
    .join(', ')
  const rhythm = hours
    ? t('jobs.schedule.intervalHours', { step, hours })
    : t('jobs.schedule.interval', { step })
  const kind = daysKind(schedule.days)

  return kind === 'all'
    ? rhythm
    : t(`jobs.schedule.on.${kind}`, { rhythm, days: dayList(t, schedule.days) })
}

/** Ритм задания словами - теми же, что у вида Tasks окна. */
export const scheduleText = (
  t: TFunction,
  schedule: TaskScheduleWire,
  clock: ClockFormatWire,
): string => {
  const time = minutesClock(schedule.at, clock)

  switch (schedule.repeat) {
    case 'once':
      return t('jobs.schedule.once', { date: dayOf(schedule.date), time })
    case 'interval':
      return intervalText(t, schedule, clock)
    case 'daily':
      return t('jobs.schedule.daily', { time })
    case 'weekly': {
      const kind = daysKind(schedule.days)

      return kind === 'list' || kind === 'all'
        ? t(kind === 'all' ? 'jobs.schedule.daily' : 'jobs.schedule.weekly', {
            time,
            days: dayList(t, schedule.days),
          })
        : t(`jobs.schedule.${kind}`, { time })
    }
    case 'monthly':
      return schedule.monthDay >= LAST_MONTH_DAY
        ? t('jobs.schedule.monthlyLast', { time })
        : t('jobs.schedule.monthly', { day: schedule.monthDay, time })
    default:
      return t('jobs.schedule.manual')
  }
}

/** День разового запуска «YYYY-MM-DD» - коротко: «Dec 21». */
const dayOf = (date: string): string => {
  const [year, month, day] = date.split('-').map(Number)

  return year && month && day
    ? new Date(year, month - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : date
}

/** Прогон ещё не кончился. */
export const isRunOpen = (run: Pick<TaskRunSummaryWire, 'state'>): boolean =>
  OPEN_RUN_STATES.has(run.state)

/**
 * Начало отчёта строкой списка - без знаков разметки: «**quiet**» в строке читалось бы звёздочками,
 * а разметку отчёт показывает целиком на своём экране.
 */
const plainPreview = (text: string): string =>
  text.replace(/\*\*|__|`/g, '').replace(/^\s*(#+|>)\s*/, '')

/** Почему прогон таков словами: сбой, пропуск или начало отчёта. */
export const runLine = (t: TFunction, run: TaskRunSummaryWire): string => {
  const said = run.failure
    ? t(`jobs.failures.${run.failure}`, { defaultValue: run.failure })
    : run.skip
      ? t(`jobs.skips.${run.skip}`, { defaultValue: run.skip })
      : plainPreview(run.preview)

  return run.folded > 1 ? t('jobs.folded', { text: said, count: run.folded }) : said
}

/**
 * Какие кнопки у прогона, как в окне: идущему и спящему - стоп (спящему ещё «разбудить»), с
 * разговором - «открыть в чате» после конца, оборванному - Continue, кончившемуся - Run again.
 */
export const runButtons = (run: TaskRunSummaryWire & { hasChat: boolean; goal: boolean }) => {
  const open = isRunOpen(run)

  return {
    stop: open,
    wake: run.state === 'sleeping',
    tell: run.hasChat,
    openChat: run.hasChat && !open,
    resume: run.hasChat && !open && RESUMABLE_FAILURES.has(run.failure),
    again: !open && run.state !== 'skipped',
  }
}
