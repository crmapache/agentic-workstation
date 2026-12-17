import type { ClockFormat } from '@shared/clock'
import type { TaskSchedule } from '@shared/tasks'

import type { DaysWords } from '../../lib/week-days.types'

/** Вкладка вида заданий: сами задания или их прогоны. */
export type TasksTab = 'tasks' | 'runs'

/** Окно правки: новое задание (null) или правка по id; undefined - закрыто. */
export type TaskEditing = string | null | undefined

/** Отказ главного процесса - код причины, текст у i18n. */
export type TasksNotice = { code: string }

/** Подстановки ритма словами: каждая есть всегда, ненужная ритму - пустая. */
export type ScheduleValues = {
  time: string
  date: string
  minute: string
  day: string
  days: string
  /** Шаг interval: «30 min», «hour», «2 hours». */
  step: string
  /** Окна interval: «9:00 AM - 6:00 PM, 8:00 PM - 10:00 PM». */
  hours: string
}

/** Ритм словами: ключ i18n, подстановки и дни interval поверх (null - каждый день). */
export type ScheduleWords = {
  key:
    | 'manual'
    | 'once'
    | 'interval'
    | 'intervalAt'
    | 'intervalHours'
    | 'daily'
    | 'weekdays'
    | 'weekend'
    | 'weekly'
    | 'everyDay'
    | 'monthly'
    | 'monthlyLast'
  values: ScheduleValues
  on: DaysWords | null
}

/** Чем ритм говорит словами окна: имена дней, день разового запуска, шаг и формат часов. */
export type ScheduleLabels = {
  weekday: (day: number) => string
  date: (ms: number) => string
  step: (minutes: number) => string
  format: ClockFormat
}

/** Ритм, который держит форма: тот же TaskSchedule, но день разового запуска - местной полночью. */
export type ScheduleForm = TaskSchedule & { day: number }

/** Вариант списка в форме: значение и подпись. */
export type Choice = { value: string; label: string; description?: string | undefined }
