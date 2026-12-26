import { localFormat } from '@shared/local-format'
import { DAY_MS } from '@shared/time-units'

import type { CalendarHeatmapDay } from '@agentic-workstation/ui/CalendarHeatmap.types'

import { weekdayDayLabel } from '../../../lib/dates.utils'

/** Недель в образце календаря - год, как у GitHub. */
const SAMPLE_WEEKS = 53

const MONTH = localFormat('en-US', { month: 'short' })

/**
 * Год дней для образца календаря с понедельника 10 ноября 2025: число дня - минуты из
 * activity(номер дня), подписи - как у настоящего календаря статистики. Последняя неделя
 * не полная - «сегодня» вторник.
 */
export const calendarSample = (activity: (index: number) => number): CalendarHeatmapDay[] =>
  Array.from({ length: SAMPLE_WEEKS * 7 - 5 }, (_, index) => {
    const date = new Date(2025, 10, 10 + index)
    const value = activity(index)

    return {
      key: String(index),
      value,
      label: weekdayDayLabel(date.getTime()),
      valueLabel: `${value}m`,
      monthLabel: date.getDate() === 1 ? MONTH.format(date) : undefined,
    }
  })

const SHORT_DAY = localFormat('en-US', { month: 'short', day: 'numeric' })

/** Понедельник недели образца листания: «сегодня» образца (14 ноября 2026) - в неделе 0. */
const sampleWeekStart = (offset: number): Date => new Date(2026, 10, 9 + offset * 7)

/** Неделя образца словами, как у календаря: «Nov 9 - Nov 15». */
export const sampleWeekLabel = (offset: number): string => {
  const start = sampleWeekStart(offset)
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)

  return `${SHORT_DAY.format(start)} - ${SHORT_DAY.format(end)}`
}

/** Неделя образца, в которой лежит день из календаря (местная полночь), - сдвиг от недели 0. */
export const sampleWeekOf = (day: number): number =>
  Math.floor(Math.round((day - sampleWeekStart(0).getTime()) / DAY_MS) / 7)
