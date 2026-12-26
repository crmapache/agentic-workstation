import { clsx } from 'clsx'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { mondayOf, weekTitle, weeksBetween } from '@shared/tracker-days'

import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../WeekBoard.module.scss'
import type { WeekSheetProps } from '../WeekBoard.types'
import { layoutWeek } from '../WeekBoard.utils'
import { useTrackerStore } from '../../tracker.store'
import { useTextSizeStore } from '../../../../state/text-size.store'
import { DayColumn } from './DayColumn'
import { DayStrip } from './DayStrip'

/** Лист недели (ADR 0223, 0289): шапка с датами и счётом, под ней семь дней во всю ширину. */
export const WeekSheet = ({ monday, days, today, width, onCollapse }: WeekSheetProps) => {
  const { t } = useTranslation()
  const folded = useTrackerStore((state) => state.folded)
  const scale = useTextSizeStore((state) => state.textSize) / 100
  const layout = layoutWeek({ days, today, width, scale, folded })
  const tasks = days.flatMap((day) => day.tasks)
  const done = tasks.filter((card) => card.done).length
  const away = weeksBetween(mondayOf(today), monday)
  const mark =
    away === 0
      ? t('tracker.week.thisWeek')
      : away === 1
        ? t('tracker.week.nextWeek')
        : away === -1
          ? t('tracker.week.lastWeek')
          : null
  const isWide = layout.days.every((day) => !day.isOpen)
  const head = (
    <>
      {onCollapse && (
        <ChevronRight className={clsx(styles.chevron, styles.chevronOpen)} aria-hidden />
      )}
      <span className={styles.title}>{weekTitle(monday)}</span>
      {mark && (
        <Badge variant="soft" tone={away === 0 ? 'accent' : 'neutral'}>
          {mark}
        </Badge>
      )}
      <span className={styles.total}>
        {tasks.length === 0
          ? t('tracker.week.empty')
          : t('tracker.week.doneOf', { done, count: tasks.length })}
      </span>
    </>
  )

  return (
    <section
      className={clsx(styles.sheet, away === 0 && styles.current)}
      aria-label={weekTitle(monday)}>
      {onCollapse ? (
        <button
          type="button"
          className={clsx(styles.head, styles.headButton)}
          aria-expanded
          onClick={onCollapse}>
          {head}
        </button>
      ) : (
        <header className={styles.head}>{head}</header>
      )}
      <div className={styles.days}>
        {layout.days.map(({ group, isOpen }) =>
          isOpen ? (
            <DayColumn
              key={group.id}
              day={group}
              today={today}
              column={layout.column}
              isCompact={layout.isCompact}
            />
          ) : (
            <DayStrip key={group.id} day={group} today={today} isWide={isWide} />
          ),
        )}
      </div>
    </section>
  )
}
