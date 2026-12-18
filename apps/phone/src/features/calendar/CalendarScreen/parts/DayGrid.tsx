import type { Ref } from 'react'
import { useTranslation } from 'react-i18next'

import type {
  CalendarWire,
  CalendarMeetingWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import styles from '../CalendarScreen.module.scss'
import type { DayBlock } from '../../calendar.types'
import { spanStyle, minuteOfDay } from '../../calendar.utils'
import { hourOf } from '../../../../lib/clock.utils'
import { midnightOf } from '../../../../lib/days.utils'
import { EventBlock } from './EventBlock'

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

/**
 * Сутки дня по часам, как сетка окна IDE: подписи часов слева, рабочее время рабочего дня светлее,
 * встречи плашками на своих местах, линия «сейчас» у сегодняшнего дня. Высота часа - токен
 * сетки, места - доли суток.
 */
export const DayGrid = ({
  data,
  day,
  today,
  now,
  blocks,
  gridRef,
  onOpen,
}: {
  data: CalendarWire
  day: string
  today: string
  now: number
  blocks: readonly DayBlock[]
  gridRef: Ref<HTMLDivElement>
  onOpen: (meeting: CalendarMeetingWire) => void
}) => {
  const { t } = useTranslation()
  const workDay = data.workDays.includes(new Date(midnightOf(day)).getDay())

  return (
    <div ref={gridRef} className={styles.grid} role="list" aria-label={t('calendar.hours')}>
      <div className={styles.hours} aria-hidden>
        {HOURS.map((hour) => (
          <span
            key={hour}
            className={styles.hour}
            // eslint-disable-next-line no-restricted-syntax -- место подписи - доля суток
            style={spanStyle(hour * 60)}>
            {hour > 0 && hourOf(hour, data.clock)}
          </span>
        ))}
      </div>
      <div className={styles.lane}>
        {HOURS.map((hour) => (
          <span key={hour} className={styles.line} aria-hidden />
        ))}
        {workDay && (
          <span
            className={styles.work}
            aria-hidden
            // eslint-disable-next-line no-restricted-syntax -- рабочее время задаёт человек в настройках IDE
            style={spanStyle(data.workHours.from, data.workHours.to)}
          />
        )}
        {blocks.map((block) => (
          <EventBlock
            key={block.meeting.key}
            block={block}
            data={data}
            now={now}
            today={today}
            onOpen={onOpen}
          />
        ))}
        {day === today && (
          <span
            className={styles.now}
            aria-hidden
            // eslint-disable-next-line no-restricted-syntax -- линия «сейчас» идёт с часами
            style={spanStyle(minuteOfDay(now, day))}
          />
        )}
      </div>
    </div>
  )
}
