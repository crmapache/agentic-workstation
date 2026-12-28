import { useState } from 'react'

import type { TrackerGroup } from '@shared/tracker'

import type { TrackerReveal } from '../tracker.types'
import { useBoard } from '../Board/Board.context'
import { COLUMN_PAGE } from './KanbanBoard.constants'

/**
 * Карточки колонки порциями: сделанного копятся сотни, и вся колонка разом - лишняя отрисовка.
 * Карточку, которую просят показать, порция достаёт сама.
 */
export const useColumnPage = (column: TrackerGroup) => {
  const { reveal } = useBoard()
  const [limit, setLimit] = useState(COLUMN_PAGE)
  const [seen, setSeen] = useState<TrackerReveal | null>(null)

  if (reveal !== seen) {
    const index = reveal ? column.tasks.findIndex((card) => card.id === reveal.cardId) : -1

    setSeen(reveal)
    if (index >= limit) setLimit(Math.ceil((index + 1) / COLUMN_PAGE) * COLUMN_PAGE)
  }

  const hidden = Math.max(0, column.tasks.length - limit)

  return {
    shown: hidden > 0 ? column.tasks.slice(0, limit) : column.tasks,
    hidden,
    next: Math.min(COLUMN_PAGE, hidden),
    showMore: () => setLimit(limit + COLUMN_PAGE),
  }
}
