import { clsx } from 'clsx'
import { CircleCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import styles from '../KanbanBoard.module.scss'
import type { FoldedColumnProps } from '../KanbanBoard.types'
import { useBoard } from '../../Board/Board.context'

/**
 * Свёрнутая колонка - полоска со счётом и названием сверху вниз. Принимает карточку целиком: в
 * колонке сделанного она встаёт первой, в остальных - последней. Нажатие раскрывает, за полоску
 * колонку и тянут.
 */
export const FoldedColumn = ({ column, onOpen }: FoldedColumnProps) => {
  const { t } = useTranslation()
  const { press, overId, draggingId } = useBoard()

  return (
    <button
      type="button"
      className={clsx(
        styles.folded,
        overId === column.id && styles.over,
        draggingId === column.id && styles.dragging,
      )}
      data-group-whole={column.id}
      data-next={column.done ? column.tasks[0]?.id : undefined}
      aria-expanded={false}
      aria-label={t('tracker.group.unfold', { title: column.title })}
      onMouseDown={(event) => press(event, { kind: 'group', id: column.id })}
      onClick={onOpen}>
      {column.done && <CircleCheck className={styles.doneIcon} aria-hidden />}
      <span className={styles.foldedCount}>{column.tasks.length}</span>
      <span className={styles.foldedTitle}>{column.title}</span>
    </button>
  )
}
