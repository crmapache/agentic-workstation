import { useState } from 'react'

import type { ZoneChoice } from './time-zone-options.types'
import { zoneChoice, findTimeZones, timeZoneOptions } from './time-zone-options.utils'

/**
 * Поиск пояса для меню выбора: набранное и найденное. first - вариант «сам» («This computer's zone»):
 * стоит первым, пока ничего не набрано. Список поясов собирается при первом открытом меню, поэтому хук
 * зовут из самого меню, а не из строки настройки.
 */
export const useZoneChoices = (first?: ZoneChoice) => {
  const [query, setQuery] = useState('')
  const [now] = useState(() => Date.now())
  const found = findTimeZones(timeZoneOptions(), query).map((option) => zoneChoice(option, now))

  return { query, setQuery, options: first && !query.trim() ? [first, ...found] : found }
}
