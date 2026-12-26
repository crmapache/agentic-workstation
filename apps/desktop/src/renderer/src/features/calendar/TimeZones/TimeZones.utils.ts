import type { ClockFormat } from '@shared/clock'
import { wallClockAt, wallTimeToUtc, offsetMinutesAt } from '@shared/zone-time'

import { pad2, dayHour, dialHour } from '@agentic-workstation/ui/TimeField.utils'

import { hhmmOfMinutes } from '../../../lib/dates.utils'
import { zoneCity, clockShort, sortedZones } from '../../../lib/time-zones.utils'
import type { ZoneRowModel } from './TimeZones.types'

/** «9», «9:30», «930», «21.30», «9:30 pm», «9p» - час, минуты и половина дня. */
const TYPED_TIME = /^(\d{1,2})(?:[:. ]?(\d{2}))?\s*(?:([ap])\.?(?:m\.?)?)?$/i

/**
 * Набранное время - минуты от полуночи; недописанное и негодное - null. Без AM и PM час 1-12 в
 * 12-часовом формате остаётся в той половине дня, что стоит в поле (isPm): она видна рядом
 * кнопкой. Час 0 и 13-23 - уже 24-часовой, при любом формате.
 */
export const typedMinutes = (text: string, format: ClockFormat, isPm: boolean): number | null => {
  const match = TYPED_TIME.exec(text.trim())

  if (!match) return null

  const hour = Number(match[1])
  const minute = Number(match[2] ?? 0)
  const half = match[3]?.toLowerCase()
  const isDial = hour >= 1 && hour <= 12

  if (hour > 23 || minute > 59 || (half && !isDial)) return null
  if (half) return dayHour(hour, half === 'p') * 60 + minute

  return (format === '12h' && isDial ? dayHour(hour, isPm) : hour) * 60 + minute
}

/** Время в поле: у 12-часового - по циферблату, половина дня стоит рядом кнопкой. */
export const fieldTime = (minutes: number, format: ClockFormat): string => {
  const hour = Math.floor(minutes / 60)

  return `${format === '12h' ? dialHour(hour) : pad2(hour)}:${pad2(minutes % 60)}`
}

/** Момент, когда на часах пояса этот день и эти минуты; часа нет (перевод стрелок) - на час позже. */
export const momentOf = (
  { day, timeZone }: Pick<ZoneRowModel, 'day' | 'timeZone'>,
  minutes: number,
): number | null => wallTimeToUtc(`${day}T${hhmmOfMinutes(minutes)}`, timeZone)

/** Полдень дня на местных часах: подпись дня пишут функции окна, а они читают местное время. */
export const dayMoment = (day: string): number => new Date(`${day}T12:00`).getTime()

/**
 * Строки панели в момент: первым - пояс этого компьютера, за ним выбранные в настройках с запада
 * на восток. Выбранный пояс, в котором человек сейчас и сидит, второй раз не стоит.
 */
export const zoneRows = (
  zones: readonly string[],
  local: string,
  moment: number,
): ZoneRowModel[] => {
  const localOffset = offsetMinutesAt(moment, local)
  const localDay = wallClockAt(moment, local).day
  const others = sortedZones(
    zones.filter((zone) => zone !== local),
    moment,
  )

  return [local, ...others].map((timeZone) => {
    const { day, minutes } = wallClockAt(moment, timeZone)

    return {
      timeZone,
      city: zoneCity(timeZone),
      short: clockShort(moment, timeZone),
      isLocal: timeZone === local,
      shift: offsetMinutesAt(moment, timeZone) - localOffset,
      day,
      isOtherDay: day !== localDay,
      minutes,
    }
  })
}
