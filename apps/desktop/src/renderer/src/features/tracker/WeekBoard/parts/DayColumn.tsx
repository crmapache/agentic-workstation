import { useState } from 'react'
import { clsx } from 'clsx'
import { useTranslation } from 'react-i18next'

import { dayShort } from '@shared/tracker-days'

import { DAY_WIDTH } from '../WeekBoard.constants'
import styles from '../WeekBoard.module.scss'
import type { DayColumnProps } from '../WeekBoard.types'
import { dayCards } from '../WeekBoard.utils'
import { useGroupActions } from '../../group-actions.hooks'
import { useTrackerStore } from '../../tracker.store'
import { ActionsMenu } from '../../ActionsMenu/ActionsMenu'
import { useBoard } from '../../Board/Board.context'
import { GroupTasks } from '../../GroupTasks/GroupTasks'
import { useTextSizeStore } from '../../../../state/text-size.store'

/**
 * День недели колонкой: шапка с датой и счётом, карточки и «Add task». Нажатие на шапку сворачивает
 * день в полоску, за неё же день тянут в поле чата - ссылкой на все его карточки (ADR 0230).
 */
export const DayColumn = ({ day, today, column, isCompact }: DayColumnProps) => {
  const { t } = useTranslation()
  const { press, reveal } = useBoard()
  const fold = useTrackerStore((state) => state.fold)
  const scale = useTextSizeStore((state) => state.textSize) / 100
  const items = useGroupActions(day)
  const [showAll, setShowAll] = useState(false)
  const isToday = day.day === today
  const isFull = column >= DAY_WIDTH.fullTitle * scale
  const done = day.tasks.filter((card) => card.done).length
  const shown = dayCards(day.tasks, showAll || day.tasks.some((card) => card.id === reveal?.id))
  const hidden = day.tasks.length - shown.length

  return (
    <section
      className={clsx(styles.day, isToday && styles.today, reveal?.id === day.id && styles.pointed)}
      data-group-column={day.id}
      aria-label={day.title}>
      <header
        className={styles.dayHead}
        onMouseDown={(event) => press(event, { kind: 'group', id: day.id })}>
        <button
          type="button"
          className={styles.dayFold}
          aria-expanded
          aria-label={t('tracker.week.foldDay', { day: day.title })}
          onClick={() => fold(day.id, true)}>
          <span className={styles.dayTitle}>
            {isFull || !day.day ? day.title : dayShort(day.day)}
          </span>
          {isToday && isFull && <span className={styles.todayMark}>{t('tracker.due.today')}</span>}
          {day.tasks.length > 0 && (
            <span
              className={styles.count}
              data-align-ignore="Счётчик мельче и стоит на базовой линии заголовка (ADR 0223)">
              {done === day.tasks.length ? done : `${done}/${day.tasks.length}`}
            </span>
          )}
        </button>
        {day.tasks.length > 0 && (
          <span className={styles.dayTools}>
            <ActionsMenu label={t('tracker.week.dayMenu', { day: day.title })} items={items} />
          </span>
        )}
      </header>
      <GroupTasks
        group={day}
        shown={shown}
        moreLabel={t(isCompact ? 'tracker.week.moreShort' : 'tracker.week.moreDone', {
          count: hidden,
        })}
        onMore={() => setShowAll(true)}
        compact={isCompact}
        withAdd
      />
    </section>
  )
}
