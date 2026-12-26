import { useRef } from 'react'
import { clsx } from 'clsx'

import { isDayOff, minuteInDay, workStartMinute } from '@shared/work-time'

import { workOn, addDays, blocksOn, startOfDay, weekdayLabel } from '../calendar.utils'
import { gridHourLabel } from '../../../lib/dates.utils'
import { useClockFormat } from '../../../state/ide-prefs.queries'
import { HOURS, PERIOD_NOON_MS } from './WeekGrid.constants'
import { useScrollToMorning } from './WeekGrid.hooks'
import styles from './WeekGrid.module.scss'
import type { WeekGridProps } from './WeekGrid.types'
import { AllDayRow } from './parts/AllDayRow'
import { DayColumn } from './parts/DayColumn'
import { ZoneLabel } from './parts/ZoneLabel'

/**
 * Сетка недели или дня: шапка дней, полоса «весь день», часы и колонки дней со встречами.
 * Рабочее время рабочих дней светлее, выходные дни темнее целиком. Пересекающиеся встречи
 * делят колонку, накладка - красной обводкой и зоной общего времени внутри самой встречи.
 */
export const WeekGrid = ({
  period,
  meetings,
  overlaps,
  sources,
  settings,
  now,
  onOpen,
}: WeekGridProps) => {
  const clockFormat = useClockFormat()
  const scroller = useRef<HTMLDivElement>(null)
  const today = startOfDay(now)
  const colorOf = (sourceId: string) => sources.find((source) => source.id === sourceId)?.color ?? 0
  const dayOff = (day: number) => isDayOff(settings, day, addDays(day, 1))

  useScrollToMorning(scroller, workStartMinute(settings, now))

  return (
    <div className={clsx(styles.grid, period.days.length === 1 && styles.single)}>
      <div className={styles.head}>
        <ZoneLabel at={period.from + PERIOD_NOON_MS} />
        {period.days.map((day) => (
          <span
            key={day}
            className={clsx(
              styles.dayName,
              dayOff(day) && styles.dayOff,
              day === today && styles.today,
            )}>
            <span className={styles.weekday}>{weekdayLabel(day)}</span>
            <span className={styles.weekdayNarrow}>{weekdayLabel(day).slice(0, 1)}</span>
            <span className={styles.dayNumber}>{new Date(day).getDate()}</span>
          </span>
        ))}
      </div>
      <AllDayRow
        days={period.days}
        meetings={meetings}
        now={now}
        colorOf={colorOf}
        isDayOff={dayOff}
        onOpen={onOpen}
      />
      <div ref={scroller} className={styles.scroller}>
        <div className={styles.body}>
          <div className={styles.hours} aria-hidden>
            {HOURS.map((hour) => (
              <span key={hour} className={styles.hour}>
                {hour > 0 && (
                  <span className={styles.hourLabel}>{gridHourLabel(hour, clockFormat)}</span>
                )}
              </span>
            ))}
          </div>
          {period.days.map((day) => (
            <DayColumn
              key={day}
              blocks={blocksOn(meetings, overlaps, day)}
              work={workOn(settings, day)}
              dayOff={dayOff(day)}
              nowMinute={day === today ? minuteInDay(now, day, addDays(day, 1)) : null}
              now={now}
              colorOf={colorOf}
              onOpen={onOpen}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
