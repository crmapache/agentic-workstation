import type { CalendarSettings } from './calendar-settings'
import { shiftDay, wallClockAt, wallTimeToUtc, machineTimeZone } from './zone-time'

/**
 * Рабочее время календаря (ADR 0114, 0293) - одни правила на сетку окна, утренний синк, разбор
 * накладки и телефон. Часы и дни человек задаёт в поясе работы: обычно это пояс компьютера, но
 * после перелёта работа может остаться прежней - тогда пояс закреплён (`workZone`), и рабочий день
 * на местных часах сдвигается, хоть и через полночь.
 */

type WorkSettings = Pick<CalendarSettings, 'workHours' | 'workDays' | 'workZone'>

const DAY_MINUTES = 24 * 60

const pad = (value: number) => String(value).padStart(2, '0')

/** Пояс, в котором заданы рабочие часы. */
export const workZoneOf = (settings: Pick<WorkSettings, 'workZone'>): string =>
  settings.workZone ?? machineTimeZone()

/** Момент, когда в поясе эти минуты этого дня; 24:00 - полночь следующего. */
const momentOf = (day: string, minutes: number, zone: string): number =>
  (minutes >= DAY_MINUTES
    ? wallTimeToUtc(shiftDay(day, 1), zone)
    : wallTimeToUtc(`${day}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`, zone)) ?? 0

const isWorkDay = (settings: WorkSettings, day: string): boolean =>
  settings.workDays.includes(new Date(`${day}T00:00:00Z`).getUTCDay())

/** «Сегодня» работы - день на часах её пояса, YYYY-MM-DD: им отмечается утренний синк. */
export const workDayAt = (settings: WorkSettings, now: number): string =>
  wallClockAt(now, workZoneOf(settings)).day

/** Когда начался этот день работы - полночь её пояса, мс. */
export const workDayStart = (settings: WorkSettings, now: number): number =>
  momentOf(workDayAt(settings, now), 0, workZoneOf(settings))

/** Идёт ли рабочее время. */
export const isWorkTime = (settings: WorkSettings, now: number): boolean => {
  const { day, minutes } = wallClockAt(now, workZoneOf(settings))
  const { from, to } = settings.workHours

  return isWorkDay(settings, day) && minutes >= from && minutes < to
}

/** Отрезок времени, мс UTC. */
export type TimeSpan = { from: number; to: number }

/** Рабочие дни, задевающие [from, to), целиком: от начала рабочего времени до конца. */
const workDaysIn = (settings: WorkSettings, from: number, to: number): TimeSpan[] => {
  const zone = workZoneOf(settings)
  const last = wallClockAt(to - 1, zone).day
  const days: TimeSpan[] = []

  for (let { day } = wallClockAt(from, zone); day <= last; day = shiftDay(day, 1)) {
    if (!isWorkDay(settings, day)) continue

    const span = {
      from: momentOf(day, settings.workHours.from, zone),
      to: momentOf(day, settings.workHours.to, zone),
    }

    if (span.to > from && span.from < to) days.push(span)
  }

  return days
}

/** Рабочие отрезки, задевающие [from, to), обрезанные им. */
export const workSpansIn = (settings: WorkSettings, from: number, to: number): TimeSpan[] =>
  workDaysIn(settings, from, to).map((day) => ({
    from: Math.max(from, day.from),
    to: Math.min(to, day.to),
  }))

/**
 * Выходной ли местный день [from, to): в нём не начинается рабочее время. Хвост пятницы после полуночи
 * субботу рабочей не делает.
 */
export const isDayOff = (settings: WorkSettings, from: number, to: number): boolean =>
  !workDaysIn(settings, from, to).some((day) => day.from >= from)

/** С какой минуты местных суток начинается рабочий день - для прокрутки сетки. */
export const workStartMinute = (settings: WorkSettings, now: number): number =>
  settings.workZone === null
    ? settings.workHours.from
    : wallClockAt(
        momentOf(workDayAt(settings, now), settings.workHours.from, settings.workZone),
        machineTimeZone(),
      ).minutes

/**
 * Минута местных суток момента внутри дня [day, next): до него - 0, после - 1440. По часам, а не по
 * прошедшему с полуночи: в день перевода стрелок встреча в 10:00 иначе вставала бы на 9:00 или 11:00.
 */
export const minuteInDay = (ms: number, day: number, next: number): number => {
  if (ms <= day) return 0
  if (ms >= next) return DAY_MINUTES

  const at = new Date(ms)

  return at.getHours() * 60 + at.getMinutes()
}
