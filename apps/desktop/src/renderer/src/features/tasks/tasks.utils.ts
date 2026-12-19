import type { ClockFormat } from '@shared/clock'
import { DEFAULT_GOAL } from '@shared/goals'
import { parseDay } from '@shared/task-clock'
import type { Task, TaskDraft, TaskWindow, TaskSchedule } from '@shared/tasks'
import { NO_CHECK, DEFAULT_STEP, LAST_MONTH_DAY } from '@shared/tasks'

import { pad2, isoDay, clockOfMinutes, clockRangeLabel } from '../../lib/dates.utils'
import { WORK_DAYS } from '../../lib/week-days.constants'
import { daysWords } from '../../lib/week-days.utils'
import { DAY_END, WINDOW_GAP, FIRST_WINDOW, WINDOW_LENGTH } from './tasks.constants'
import type { ScheduleForm, ScheduleWords, ScheduleLabels, ScheduleValues } from './tasks.types'

/** Окно словами: «9:00 AM - 6:00 PM», окно в одну минуту - одним часом. */
const windowLabel = (window: TaskWindow, format: ClockFormat) =>
  window.from === window.to
    ? clockOfMinutes(window.from, format)
    : clockRangeLabel(window.from, window.to, format)

/**
 * Минута «каждый час в :30» - бывший часовой ритм (ADR 0219): шаг в час и одно окно от минуты
 * первого часа до того же часа последнего. null - ритм говорит окнами.
 */
const hourlyMinute = ({ every, windows }: TaskSchedule): number | null => {
  const [window] = windows

  if (every !== 60 || windows.length !== 1 || !window) return null

  return window.from < 60 && window.to >= 23 * 60 + window.from ? window.from : null
}

/**
 * Ритм словами для строки задания: ключ i18n и подстановки. Дни - общими словами недели
 * («Weekdays», «Mon-Thu, Sat»), 31-е число - «последний день месяца»; у interval дни встают поверх
 * шага и окон, пустые - каждый день.
 */
export const scheduleWords = (schedule: TaskSchedule, labels: ScheduleLabels): ScheduleWords => {
  const values = (patch: Partial<ScheduleValues>): ScheduleValues => ({
    time: clockOfMinutes(schedule.at, labels.format),
    date: '',
    minute: '',
    day: '',
    days: '',
    step: '',
    hours: '',
    ...patch,
  })
  const plain = (
    key: ScheduleWords['key'],
    patch: Partial<ScheduleValues> = {},
  ): ScheduleWords => ({
    key,
    values: values(patch),
    on: null,
  })

  switch (schedule.repeat) {
    case 'manual':
      return plain('manual')
    case 'once': {
      const day = parseDay(schedule.date)

      return plain('once', { date: day ? labels.date(day.getTime()) : schedule.date })
    }
    case 'interval': {
      const on = schedule.days.length > 0 ? daysWords(schedule.days, labels.weekday) : null
      const step = labels.step(schedule.every)
      const minute = hourlyMinute(schedule)
      const hours = schedule.windows.map((window) => windowLabel(window, labels.format)).join(', ')

      if (minute !== null) return { ...plain('intervalAt', { minute: pad2(minute) }), on }

      return { ...plain(hours ? 'intervalHours' : 'interval', { step, hours }), on }
    }
    case 'daily':
      return plain('daily')
    case 'weekly': {
      const days = daysWords(schedule.days, labels.weekday)

      if (schedule.days.length === 0) return plain('everyDay')

      return days.key === 'list' ? plain('weekly', { days: days.days }) : plain(days.key)
    }
    case 'monthly':
      return schedule.monthDay >= LAST_MONTH_DAY
        ? plain('monthlyLast')
        : plain('monthly', { day: String(schedule.monthDay) })
  }
}

/**
 * Окно, которое встаёт по «Add hours»: первое - рабочий день, следующее - через час после конца
 * прошлого, на два часа и не за полночь (окно через полночь ставит сам человек).
 */
export const nextWindow = (windows: readonly TaskWindow[]): TaskWindow => {
  const last = windows.at(-1)

  if (!last) return FIRST_WINDOW

  const from = Math.min(last.to + WINDOW_GAP, DAY_END - WINDOW_LENGTH)

  return { from, to: from + WINDOW_LENGTH }
}

/** Ритм формы: день разового запуска - местной полночью (завтра, если дня нет). */
export const formOf = (schedule: TaskSchedule, now: number): ScheduleForm => {
  const tomorrow = new Date(now)

  tomorrow.setHours(0, 0, 0, 0)
  tomorrow.setDate(tomorrow.getDate() + 1)

  return { ...schedule, day: parseDay(schedule.date)?.getTime() ?? tomorrow.getTime() }
}

/** Ритм на сохранение: день формы - строкой. */
export const scheduleOf = ({ day, ...schedule }: ScheduleForm): TaskSchedule => ({
  ...schedule,
  date: schedule.repeat === 'once' ? isoDay(day) : schedule.date,
})

/**
 * Новое задание: папка - открытый проект (задание принадлежит ему), каждый день в девять,
 * вопросы - в уведомления; поручение - с подтверждением каждого сообщения людям.
 */
export const blankDraft = (projectPath: string): TaskDraft => ({
  id: null,
  kind: 'schedule',
  name: '',
  projectPath,
  prompt: '',
  schedule: {
    repeat: 'daily',
    at: 9 * 60,
    days: [...WORK_DAYS],
    monthDay: 1,
    date: '',
    every: DEFAULT_STEP,
    windows: [],
  },
  enabled: true,
  catchUp: true,
  report: true,
  // Провайдер, пока человек его не выбрал, форма считает при показе (effectiveProvider).
  provider: 'claude',
  model: '',
  effort: '',
  permissionMode: 'default',
  goal: DEFAULT_GOAL,
  check: NO_CHECK,
  instructions: 'full',
  dailyBudgetUsd: 0,
})

export const draftOf = ({
  createdAt: _c,
  updatedAt: _u,
  nextAt: _n,
  skipAt: _s,
  checkState: _k,
  spend: _p,
  ...task
}: Task): TaskDraft => task
