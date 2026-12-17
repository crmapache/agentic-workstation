import { isRecord } from '@shared/records'
import { parseDay } from '@shared/task-clock'
import type { TaskWindow, TaskSchedule } from '@shared/tasks'
import { TASK_STEPS, WINDOWS_MAX, DEFAULT_STEP, TASK_REPEATS, LAST_MONTH_DAY } from '@shared/tasks'

import { text, clamp, number } from './task-parse-values'

/** Последняя минута суток: окна и время - минуты от полуночи, меньше 24:00. */
const DAY_END = 24 * 60 - 1

/** Окна interval: только объекты, минуты в пределах суток, не больше WINDOWS_MAX. */
const windowsOf = (raw: unknown): TaskWindow[] =>
  (Array.isArray(raw) ? raw : [])
    .filter(isRecord)
    .slice(0, WINDOWS_MAX)
    .map((window) => ({
      from: clamp(window['from'], 0, DAY_END, 0),
      to: clamp(window['to'], 0, DAY_END, DAY_END),
    }))

/**
 * Бывший «каждый час в :MM» (до ADR 0219) - interval с шагом в час: в :00 - весь день, в другую
 * минуту - окно от неё до последнего такого часа суток. Прогоны те же, дни - все, как и шло.
 */
const fromHourly = (at: unknown): Pick<TaskSchedule, 'repeat' | 'days' | 'every' | 'windows'> => {
  const minute = clamp(at, 0, DAY_END, 0) % 60

  return {
    repeat: 'interval',
    days: [],
    every: DEFAULT_STEP,
    windows: minute === 0 ? [] : [{ from: minute, to: 23 * 60 + minute }],
  }
}

/**
 * Ритм задания с диска, из окна и из ответа модели. Поля плоские и живут все сразу: вернулся на
 * прежний ритм - его дни и окна на месте. Шаг не из TASK_STEPS - шаг по умолчанию.
 */
export const scheduleOf = (raw: unknown): TaskSchedule => {
  const stored = isRecord(raw) ? raw : {}
  const days = Array.isArray(stored['days']) ? stored['days'] : []
  const every = number(stored['every'], DEFAULT_STEP)
  const schedule: TaskSchedule = {
    repeat: TASK_REPEATS.find((repeat) => repeat === stored['repeat']) ?? 'manual',
    at: clamp(stored['at'], 0, DAY_END, 9 * 60),
    days: [...new Set(days.map((day) => clamp(day, 1, 7, 1)))].sort(),
    monthDay: clamp(stored['monthDay'], 1, LAST_MONTH_DAY, 1),
    date: parseDay(text(stored['date'], 10)) ? text(stored['date'], 10) : '',
    every: TASK_STEPS.includes(every) ? every : DEFAULT_STEP,
    windows: windowsOf(stored['windows']),
  }

  return stored['repeat'] === 'hourly' ? { ...schedule, ...fromHourly(stored['at']) } : schedule
}
