/**
 * Пояса словами для человека: панель Time zones календаря и её список в Settings → Calendar
 * (ADR 0270). Сам счёт времени в поясе - shared/zone-time.ts.
 */

import { offsetMinutesAt } from '@shared/zone-time'

import { CLOCK_SHORTS, RENAMED_CITIES } from './time-zones.constants'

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

/** Как пояс назван в стиле Intl: «Central Time», «Central Standard Time», «CST». */
export const clockName = (
  ms: number,
  timeZone: string,
  style: 'long' | 'short' | 'longGeneric' | 'shortGeneric',
): string =>
  new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: style })
    .formatToParts(ms)
    .find((part) => part.type === 'timeZoneName')?.value ?? ''

/** Сокращение часов по их полному имени: из своего словаря, американские - из Intl; нет - пусто. */
export const shortOf = (long: string, ms: number, timeZone: string): string => {
  const known = CLOCK_SHORTS[long]

  if (known) return known

  const short = clockName(ms, timeZone, 'short')

  return /^[A-Z]{2,5}$/.test(short) ? short : ''
}

/** Сокращение часов пояса в момент: зимой «CST», летом «CDT». */
export const clockShort = (ms: number, timeZone: string): string =>
  shortOf(clockName(ms, timeZone, 'long'), ms, timeZone)

/**
 * Имя пояса без оглядки на сезон: «Central Time»; там, где стрелок не переводят, - «Central Standard
 * Time», «India Standard Time». У безымянного - пусто.
 */
export const clockTitle = (timeZone: string): string => {
  if (timeZone === 'UTC') return 'Coordinated Universal Time'

  const generic = clockName(Date.UTC(2026, 0, 15), timeZone, 'longGeneric')

  return generic.startsWith('GMT') ? '' : generic
}

/** Пояс одной строкой под городом: «Central Time (CST) · GMT-6». */
export const zoneNote = (ms: number, timeZone: string): string => {
  const title = clockTitle(timeZone)
  const short = clockShort(ms, timeZone)
  const name = title && short ? `${title} (${short})` : title || short

  return [name, gmtLabel(ms, timeZone)].filter(Boolean).join(' · ')
}

/** Пояса с запада на восток, как часы идут по карте; одинаковые часы - по имени города. */
export const sortedZones = (zones: readonly string[], ms: number): string[] =>
  zones.toSorted(
    (left, right) =>
      offsetMinutesAt(ms, left) - offsetMinutesAt(ms, right) ||
      zoneCity(left).localeCompare(zoneCity(right)),
  )
