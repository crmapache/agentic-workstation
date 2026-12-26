import type { RefObject } from 'react'
import { useRef, useState, useLayoutEffect } from 'react'

import type { TrackerList, TrackerGroup } from '@shared/tracker'

import type { TrackerReveal } from '../tracker.types'
import { useBoard } from '../Board/Board.context'
import { COLUMN_PAGE } from './KanbanBoard.constants'
import { boardStartOf } from './KanbanBoard.utils'

/**
 * Доска открывается на колонке с работой, а не на первой: слева бывают десятки сделанных. Раз на
 * лист - дальше её листает человек. Просят показать карточку - к ней доску ставит useBoardReveal.
 */
export const useBoardStart = (list: TrackerList): RefObject<HTMLDivElement | null> => {
  const row = useRef<HTMLDivElement | null>(null)
  const { today, reveal } = useBoard()
  const opened = useRef<string | null>(null)

  useLayoutEffect(() => {
    const node = row.current

    // Вид открывают впервые - ширины у него ещё нет, и ставить доску некуда: в следующий раз.
    if (!node || node.clientWidth === 0 || opened.current === list.id) return

    opened.current = list.id

    if (reveal && !reveal.still) return

    const start = boardStartOf(list.groups, today)

    if (start?.kind === 'end') node.scrollLeft = node.scrollWidth

    const column =
      start?.kind === 'column' &&
      node.querySelector(`[data-group-column="${CSS.escape(start.id)}"]`)

    if (!column) return

    // Колонка встаёт на поле доски, как первая, а не вплотную к краю.
    const inset = Number.parseFloat(getComputedStyle(node).paddingInlineStart) || 0

    node.scrollLeft +=
      column.getBoundingClientRect().left - node.getBoundingClientRect().left - inset
  }, [list, today, reveal])

  return row
}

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
