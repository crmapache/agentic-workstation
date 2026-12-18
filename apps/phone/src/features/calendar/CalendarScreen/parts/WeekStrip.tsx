import clsx from 'clsx'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { CalendarWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import styles from '../CalendarScreen.module.scss'
import { dotsOn } from '../../calendar.utils'
import { dayText, dayNumber, weekdayText } from '../../../../lib/days.utils'

/**
 * Неделя над сеткой: семь дней с понедельника, под числом - точки цветов календарей, у которых в
 * этот день встречи. Выбранный день залит, сегодняшний - числом акцента; стрелки листают неделю.
 */
export const WeekStrip = ({
  week,
  day,
  today,
  data,
  onPick,
  onStep,
}: {
  week: readonly string[]
  day: string
  today: string
  data: CalendarWire | undefined
  onPick: (day: string) => void
  onStep: (step: -1 | 1) => void
}) => {
  const { t } = useTranslation()

  return (
    <div
      className={styles.strip}
      data-align-ignore="стрелки листания - по середине полосы дней, а день недели, число и точки стоят столбцом">
      <IconButton
        icon={ChevronLeft}
        size="touch"
        label={t('calendar.previousWeek')}
        onClick={() => onStep(-1)}
      />
      <div className={styles.week} role="group" aria-label={t('calendar.week')}>
        {week.map((one) => (
          <button
            key={one}
            type="button"
            className={clsx(
              styles.day,
              one === day && styles.picked,
              one === today && styles.today,
            )}
            aria-pressed={one === day}
            aria-label={dayText(one)}
            onClick={() => onPick(one)}>
            <span className={styles.weekday}>{weekdayText(one)}</span>
            <span className={styles.number}>{dayNumber(one)}</span>
            <span className={styles.dots}>
              {(data ? dotsOn(data.meetings, data.sources, one) : []).map((color) => (
                <span key={color} className={clsx(styles.dot, styles[`tone${color}`])} />
              ))}
            </span>
          </button>
        ))}
      </div>
      <IconButton
        icon={ChevronRight}
        size="touch"
        label={t('calendar.nextWeek')}
        onClick={() => onStep(1)}
      />
    </div>
  )
}
