/**
 * Пояса словами для человека: панель Time zones календаря и её список в Settings → Calendar
 * (ADR 0270). Сам счёт времени в поясе - shared/zone-time.ts.
 */

import { offsetMinutesAt } from '@shared/zone-time'

import { RENAMED_CITIES } from './time-zones.constants'

/** Город пояса: «America/Costa_Rica» - «Costa Rica», «America/Argentina/Salta» - «Salta». */
export const zoneCity = (timeZone: string): string =>
  RENAMED_CITIES[timeZone] ?? (timeZone.split('/').at(-1) ?? timeZone).replaceAll('_', ' ')

/** Часы и минуты разницы без знака: 330 - «5:30», 420 - «7». */
const hoursText = (minutes: number): string => {
  const size = Math.abs(minutes)
  const rest = size % 60

  return `${Math.floor(size / 60)}${rest > 0 ? `:${String(rest).padStart(2, '0')}` : ''}`
}

/** Разница со знаком: 420 - «+7», -330 - «-5:30». */
export const signedHours = (minutes: number): string =>
  `${minutes < 0 ? '-' : '+'}${hoursText(minutes)}`

/** Смещение от UTC, как его пишут в письмах: «GMT+5:30», у нулевого - «GMT». */
export const gmtLabel = (ms: number, timeZone: string): string => {
  const offset = offsetMinutesAt(ms, timeZone)

  return offset === 0 ? 'GMT' : `GMT${signedHours(offset)}`
}

/** Пояса с запада на восток, как часы идут по карте; одинаковые часы - по имени города. */
export const sortedZones = (zones: readonly string[], ms: number): string[] =>
  zones.toSorted(
    (left, right) =>
      offsetMinutesAt(ms, left) - offsetMinutesAt(ms, right) ||
      zoneCity(left).localeCompare(zoneCity(right)),
  )
