import { useState, useEffect } from 'react'

import { useHolidayStore } from './holiday.store'
import { holidayUnder, msUntilNextDay } from './holiday.utils'

/**
 * Наряжена ли панель сейчас (24 декабря - 3 января). Пересчёт - на границе суток:
 * панель держат открытой неделями. Переключатель для просмотра слушается только в dev:
 * в сборке забытое «on» значило бы вечную зиму.
 */
export const useHoliday = (): boolean => {
  const stored = useHolidayStore((store) => store.override)
  const override = import.meta.env.DEV ? stored : 'auto'
  const [today, setToday] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setTimeout(() => setToday(new Date()), msUntilNextDay(today))

    return () => window.clearTimeout(timer)
  }, [today])

  return holidayUnder(override, today)
}
