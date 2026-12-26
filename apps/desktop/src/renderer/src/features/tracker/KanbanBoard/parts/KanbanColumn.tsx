import { clsx } from 'clsx'
import { useTranslation } from 'react-i18next'

import { useColumnPage } from '../KanbanBoard.hooks'
import styles from '../KanbanBoard.module.scss'
import type { KanbanColumnProps } from '../KanbanBoard.types'
import { useTrackerStore } from '../../tracker.store'
import { useBoard } from '../../Board/Board.context'
import { GroupTasks } from '../../GroupTasks/GroupTasks'
import { AddTask } from '../../GroupTasks/parts/AddTask'
import { ColumnHead } from './ColumnHead'

/**
 * Колонка канбана: шапка, карточки со своей прокруткой порциями и «Add task» под ними. В колонку
 * сделанного новую карточку не заводят - туда переносят и отмечают.
 */
export const KanbanColumn = ({ column }: KanbanColumnProps) => {
  const { t } = useTranslation()
  const { draggingId } = useBoard()
  const fold = useTrackerStore((state) => state.fold)
  const { shown, hidden, next, showMore } = useColumnPage(column)

  return (
    <section
      className={clsx(styles.column, draggingId === column.id && styles.dragging)}
      data-group-column={column.id}
      aria-label={column.title}>
      <ColumnHead column={column} onFold={() => fold(column.id, true)} />
      <div className={styles.cards} data-board-scroll="">
        <GroupTasks
          group={column}
          shown={shown}
          moreLabel={t('tracker.group.showMore', { next, count: hidden })}
          onMore={showMore}
        />
      </div>
      {!column.done && (
        <div className={styles.add}>
          <AddTask groupId={column.id} />
        </div>
      )}
    </section>
  )
}
