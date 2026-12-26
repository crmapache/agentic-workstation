import { useState } from 'react'

import { DEFAULT_CALENDAR_SETTINGS } from '@shared/calendar-settings'

import { ZONE_TICK_MS } from '../calendar.constants'
import { useMachineTimeZone } from '../../../lib/machine-zone.hooks'
import { useNow } from '../../../lib/now.hooks'
import { useCalendar } from '../../../state/calendar.queries'
import type { ZoneRowModel } from './TimeZones.types'
import { momentOf, zoneRows } from './TimeZones.utils'

/**
 * Один момент на все строки панели: пока человек ничего не набрал, это «сейчас» и часы идут;
 * набрал время в любом поясе - момент стоит, и остальные показывают его же. Панель закрыли - при
 * следующем открытии снова «сейчас».
 */
export const useZoneBoard = () => {
  const [picked, setPicked] = useState<number | null>(null)
  const now = useNow(picked === null, ZONE_TICK_MS)
  const zones = (useCalendar().data?.settings ?? DEFAULT_CALENDAR_SETTINGS).timeZones
  const local = useMachineTimeZone()

  const pick = (row: ZoneRowModel, minutes: number) => setPicked(momentOf(row, minutes))

  return {
    rows: zoneRows(zones, local, picked ?? now),
    /** В настройках не выбран ни один пояс. */
    isEmpty: zones.length === 0,
    isNow: picked === null,
    pick,
    reset: () => setPicked(null),
  }
}
