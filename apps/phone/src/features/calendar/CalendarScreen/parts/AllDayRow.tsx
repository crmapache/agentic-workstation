import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import type {
  CalendarWire,
  CalendarMeetingWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import styles from '../CalendarScreen.module.scss'
import { colorOf } from '../CalendarScreen.utils'
import { isPast, allDayOn } from '../../calendar.utils'

/** События на весь день над часами: плашки цвета календаря, нажатие - карточка. */
export const AllDayRow = ({
  data,
  day,
  now,
  today,
  onOpen,
}: {
  data: CalendarWire
  day: string
  now: number
  today: string
  onOpen: (meeting: CalendarMeetingWire) => void
}) => {
  const { t } = useTranslation()
  const meetings = allDayOn(data.meetings, day)

  if (meetings.length === 0) return null

  return (
    <div className={styles.allDay} role="list" aria-label={t('calendar.allDay')}>
      {meetings.map((meeting) => (
        <button
          key={meeting.key}
          type="button"
          role="listitem"
          className={clsx(
            styles.chip,
            styles[`tone${colorOf(data, meeting)}`],
            isPast(meeting, now, today) && styles.past,
          )}
          onClick={() => onOpen(meeting)}>
          {meeting.title || t('calendar.noTitle')}
        </button>
      ))}
    </div>
  )
}
