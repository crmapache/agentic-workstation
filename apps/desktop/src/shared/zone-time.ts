import { DAY_MS, MINUTE_MS } from './time-units'

/** Смещение пояса в момент: «-06:00». Правила поясов и летнего времени знает Intl. */
export const offsetAt = (moment: Date, timeZone: string): string => {
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(moment)
      .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT'
  const offset = name.replace('GMT', '')

  return offset === '' ? '+00:00' : offset
}

/** «-06:00» - в минуты: -360. */
export const minutesOf = (offset: string): number => {
  const sign = offset.startsWith('-') ? -1 : 1
  const [hours = 0, minutes = 0] = offset.slice(1).split(':').map(Number)

  return sign * (hours * 60 + minutes)
}

/** Знает ли Intl такой пояс IANA («Europe/Madrid»). */
export const isTimeZone = (timeZone: string): boolean => {
  if (!timeZone) return false

  try {
    new Intl.DateTimeFormat('en-US', { timeZone })

    return true
  } catch {
    return false
  }
}

/** Столько пояс компьютера не переспрашивают: спросить Intl дороже, чем написать час. */
const ZONE_FRESH_MS = 1000

let known = { zone: '', at: Number.NEGATIVE_INFINITY }

/** Пояс этого компьютера прямо сейчас, мимо памяти: сторожу смены пояса (ADR 0293). */
export const readMachineTimeZone = (): string => {
  // eslint-disable-next-line no-restricted-syntax -- единственное место, где пояс и спрашивают
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

  known = { zone, at: Date.now() }

  return zone
}

/**
 * Пояс этого компьютера («America/Costa_Rica»). Он меняется на ходу (перелёт, настройка системы),
 * поэтому в постоянную его не кладут: зовут каждый раз, а память здесь - на секунду.
 */
export const machineTimeZone = (): string =>
  Math.abs(Date.now() - known.at) < ZONE_FRESH_MS ? known.zone : readMachineTimeZone()

/** Смещение пояса от UTC в момент, минуты: Мадрид зимой - 60. */
export const offsetMinutesAt = (ms: number, timeZone: string): number =>
  minutesOf(offsetAt(new Date(ms), timeZone))

/** Что показывают часы пояса: день «2026-12-23» и минуты от его полуночи. */
export type WallClock = { day: string; minutes: number }

/** Часы пояса в момент - обратное к wallTimeToUtc. */
export const wallClockAt = (ms: number, timeZone: string): WallClock => {
  const wall = new Date(ms + offsetMinutesAt(ms, timeZone) * MINUTE_MS)

  return {
    day: wall.toISOString().slice(0, 10),
    minutes: wall.getUTCHours() * 60 + wall.getUTCMinutes(),
  }
}

/** Дата через days дней: «2026-12-31» и 1 - «2027-01-01». */
export const shiftDay = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

const WALL_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/

/**
 * Местное время на часах пояса («2026-11-24T09:30» или дата - полночь) - в мс UTC. Смещение
 * берётся дважды: на догадке и на уточнённом моменте, иначе в день перевода часов время
 * съехало бы на час. Час, которого нет (весной стрелки прыгнули), - на час позже, как у
 * календарей. Негодная строка - null.
 */
export const wallTimeToUtc = (wall: string, timeZone: string): number | null => {
  const match = WALL_TIME.exec(wall)

  if (!match) return null

  const [year = 0, month = 1, day = 1, hour = 0, minute = 0] = match
    .slice(1)
    .map((part) => Number(part ?? 0))
  const naive = Date.UTC(year, month - 1, day, hour, minute)

  if (new Date(naive).getUTCDate() !== day || hour > 23 || minute > 59) return null

  const first = naive - minutesOf(offsetAt(new Date(naive), timeZone)) * MINUTE_MS

  return naive - minutesOf(offsetAt(new Date(first), timeZone)) * MINUTE_MS
}
