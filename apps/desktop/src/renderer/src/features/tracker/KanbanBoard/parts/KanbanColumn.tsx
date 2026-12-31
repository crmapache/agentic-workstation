import { clsx } from 'clsx'
import { useTranslation } from 'react-i18next'

import { useColumnPage } from '../KanbanBoard.hooks'
import styles from '../KanbanBoard.module.scss'
import type { KanbanColumnProps } from '../KanbanBoard.types'
import { useGroupSorting } from '../../tracker-sort.hooks'
import { useTrackerStore } from '../../tracker.store'
import { useBoard } from '../../Board/Board.context'
import { GroupTasks } from '../../GroupTasks/GroupTasks'
import { AddTask } from '../../GroupTasks/parts/AddTask'
import { ColumnHead } from './ColumnHead'

/**
 * Колонка канбана: шапка, карточки со своей прокруткой порциями и «Add task» под ними. В колонку
 * сделанного новую карточку не заводят - туда переносят и отмечают. У пустой поля под карточки нет:
 * первую она принимает целиком, как свёрнутая полоска, и подсвечивается вся.
 */
export const KanbanColumn = ({ column }: KanbanColumnProps) => {
  const { t } = useTranslation()
  const { draggingId, overId, reveal } = useBoard()
  const fold = useTrackerStore((state) => state.fold)
  const { shown, hidden, next, showMore } = useColumnPage(column)
  const { sorting } = useGroupSorting(column.id)
  // Плашка сортировки стоит среди карточек и переживает их: задачи могли унести, пока она висела.
  const isEmpty = column.tasks.length === 0 && !sorting

  return (
    <section
      className={clsx(
        styles.column,
        overId === column.id && styles.over,
        draggingId === column.id && styles.dragging,
        reveal?.id === column.id && styles.pointed,
      )}
      data-group-column={column.id}
      data-group-whole={isEmpty ? column.id : undefined}
      aria-label={column.title}>
      <ColumnHead column={column} onFold={() => fold(column.id, true)} />
      {!isEmpty && (
        <div className={styles.cards} data-board-scroll="">
          <GroupTasks
            group={column}
            shown={shown}
            moreLabel={t('tracker.group.showMore', { next, count: hidden })}
            onMore={showMore}
          />
        </div>
      )}
      {!column.done && (
        <div className={styles.add}>
          <AddTask groupId={column.id} />
        </div>
      )}
    </section>
  )
}
