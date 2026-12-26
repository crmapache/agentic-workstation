import { localFormat } from '@shared/local-format'
import type { Scenario, ScenarioSchedule } from '@shared/scenarios'

import { isoDay, daysBetween } from '../../lib/dates.utils'

/**
 * Часы на экране (schedule.ts, timetable.ts, due.ts в ACC): ближайший срок формы, расписание
 * по дням - таймплан, а не список: дни заголовками, час в жёлобе, одна строка на договорённость.
 */

/** Минуты в поле часа - по пять: это договор с утром, а не будильник. */
export const MINUTE_STEP = 5

export const WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 7]

/** Форма открывается на «примерно через час», вверх до пяти минут: не сию секунду, а как доделаю. */
export const defaultHour = (now: number): number => {
  const then = new Date(now)
  const minutes = then.getHours() * 60 + then.getMinutes() + 60

  return (Math.ceil(minutes / MINUTE_STEP) * MINUTE_STEP) % (24 * 60)
}

/** День недели момента по ISO: 1 - понедельник, 7 - воскресенье (как weekday расписания). */
export const isoWeekday = (at: number): number => new Date(at).getDay() || 7

/** Имя дня недели в локали (1 - понедельник). */
export const weekdayName = (weekday: number, style: 'short' | 'long' = 'short'): string =>
  new Intl.DateTimeFormat('en', { weekday: style, timeZone: 'UTC' }).format(
    new Date(Date.UTC(2025, 0, 5 + Math.min(Math.max(weekday, 1), 7))),
  )

/** Сколько ждать: «5m», «3h», «2d»; меньше минуты - now. */
export const countdown = (ms: number): string => {
  const minutes = Math.floor(ms / 60_000)

  if (minutes < 1) return 'now'
  if (minutes < 60) return `${minutes}m`

  const hours = Math.floor(minutes / 60)

  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`
}

/** Порядок: пропущенные разовые сверху, потом по ближайшему сроку, потом по часу. */
export const orderedSchedules = (schedules: readonly ScenarioSchedule[]): ScenarioSchedule[] =>
  [...schedules].sort((left, right) => {
    const missed =
      Number(right.missedAt > 0 && right.nextAt === 0) -
      Number(left.missedAt > 0 && left.nextAt === 0)

    if (missed !== 0) return missed
    if (left.nextAt !== right.nextAt) {
      return (left.nextAt || Number.MAX_SAFE_INTEGER) - (right.nextAt || Number.MAX_SAFE_INTEGER)
    }

    return left.at - right.at
  })

/** Часы одного сценария. */
export const schedulesOf = (
  schedules: readonly ScenarioSchedule[],
  scenario: Pick<Scenario, 'id' | 'scope'>,
): ScenarioSchedule[] =>
  orderedSchedules(
    schedules.filter((one) => one.scenarioId === scenario.id && one.scope === scenario.scope),
  )

export type TimetableRow = {
  schedule: ScenarioSchedule
  scenario: Scenario | null
  at: number
  missed: boolean
}

export type TimetableDay = { key: string; at: number; awayInDays: number; rows: TimetableRow[] }

export type Timetable = { missed: TimetableRow[]; days: TimetableDay[]; count: number }

/**
 * Расписание по дням: место строке даёт ближайший срок. Исключение - разовый час, прошедший
 * при закрытой IDE: без своей строки наверху он исчез бы бесследно.
 */
export const timetableOf = (
  schedules: readonly ScenarioSchedule[],
  scenarios: readonly Scenario[],
  now: number,
): Timetable => {
  const missed: TimetableRow[] = []
  const days: TimetableDay[] = []

  for (const schedule of orderedSchedules(schedules)) {
    const scenario =
      scenarios.find((one) => one.id === schedule.scenarioId && one.scope === schedule.scope) ??
      null

    if (schedule.nextAt <= 0) {
      if (schedule.missedAt > 0)
        missed.push({ schedule, scenario, at: schedule.missedAt, missed: true })
      continue
    }

    const row = { schedule, scenario, at: schedule.nextAt, missed: false }
    const key = isoDay(schedule.nextAt)
    const day = days.find((one) => one.key === key)

    if (day) day.rows.push(row)
    else
      days.push({
        key,
        at: schedule.nextAt,
        awayInDays: daysBetween(now, schedule.nextAt),
        rows: [row],
      })
  }

  return {
    missed,
    days,
    count: missed.length + days.reduce((sum, day) => sum + day.rows.length, 0),
  }
}

/**
 * Минуты от полуночи момента - час пропущенной строки. Её место - когда её пропустили, а не
 * нынешний час записи: разовый, передвинутый после пропуска, говорил бы, что пропущен в новое время.
 */
export const minutesOfDay = (at: number): number => {
  const moment = new Date(at)

  return moment.getHours() * 60 + moment.getMinutes()
}

const dayAndDate = localFormat('en', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

/** «Tue, Oct 21» - заголовок дня расписания дальше завтрашнего и дата рядом с Today/Tomorrow. */
export const dayLabel = (at: number): string => dayAndDate.format(new Date(at))
