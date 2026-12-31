import { clsx } from 'clsx'
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { weekdayShort } from '@shared/tracker-days'

import styles from '../WeekBoard.module.scss'
import type { DayStripProps } from '../WeekBoard.types'
import { useTrackerStore } from '../../tracker.store'
import { useBoard } from '../../Board/Board.context'

/**
 * День, которому на неделе места не досталось: полоска с днём недели, числом и счётом сделанного.
 * Принимает карточку целиком, нажатие раскрывает.
 */
export const DayStrip = ({ day, today, isWide }: DayStripProps) => {
  const { t } = useTranslation()
  const { overId, reveal } = useBoard()
  const fold = useTrackerStore((state) => state.fold)
  const open = day.tasks.filter((card) => !card.done).length

  return (
    <button
      type="button"
      className={clsx(
        styles.strip,
        isWide && styles.stripWide,
        overId === day.id && styles.over,
        day.day === today && styles.today,
        reveal?.id === day.id && styles.pointed,
      )}
      data-group-whole={day.id}
      aria-expanded={false}
      aria-label={t('tracker.week.openDay', { day: day.title })}
      onClick={() => fold(day.id, false)}>
      <span className={styles.stripDay}>{day.day && weekdayShort(day.day)}</span>
      <span className={styles.stripDate}>{Number(day.day?.slice(8))}</span>
      {day.tasks.length > 0 && (
        <span className={clsx(styles.stripCount, open > 0 && styles.stripOpen)}>
          {open === 0 && <Check className={styles.stripCheck} aria-hidden />}
          <span className={styles.stripNumber}>{open > 0 ? open : day.tasks.length}</span>
        </span>
      )}
    </button>
  )
}
