import { clsx } from 'clsx'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { weekTitle } from '@shared/tracker-days'

import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../WeekBoard.module.scss'
import type { PastLineProps } from '../WeekBoard.types'

/** Прошлая неделя строкой: даты, сколько было по дням столбиками, что не сделано и счёт. */
export const PastLine = ({ week, onOpen }: PastLineProps) => {
  const { t } = useTranslation()
  const top = Math.max(1, ...week.counts)

  return (
    <button type="button" className={styles.line} aria-expanded={false} onClick={onOpen}>
      <ChevronRight className={styles.chevron} aria-hidden />
      <span className={styles.lineTitle}>{weekTitle(week.monday)}</span>
      <span className={styles.bars} aria-hidden>
        {week.counts.map((count, index) => (
          <span
            key={index}
            className={clsx(styles.bar, count === 0 && styles.barEmpty)}
            // eslint-disable-next-line no-restricted-syntax -- высота столбика - доля карточек дня
            style={{ height: `${(count / top) * 100}%` }}
          />
        ))}
      </span>
      {week.left > 0 && (
        <Badge variant="soft" tone="danger">
          {t('tracker.week.notDone', { count: week.left })}
        </Badge>
      )}
      <span className={styles.total}>
        {t('tracker.week.doneOf', { done: week.total - week.left, count: week.total })}
      </span>
    </button>
  )
}
