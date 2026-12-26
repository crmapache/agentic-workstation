import { useRef, useMemo, useEffect, useCallback } from 'react'

import { useBoardReveal } from '../tracker-reveal.hooks'
import { useTrackerActions } from '../tracker.actions'
import { DAY_TICK_MS } from '../tracker.constants'
import { neighboursOf } from '../tracker.utils'
import { KanbanBoard } from '../KanbanBoard/KanbanBoard'
import { WeekBoard } from '../WeekBoard/WeekBoard'
import { useNow } from '../../../lib/now.hooks'
import { dropIntoChat } from '../../../state/chat-drop.store'
import type { BoardContextValue } from './Board.context'
import { BoardContext } from './Board.context'
import { useBoardDrag } from './Board.hooks'
import styles from './Board.module.scss'
import type { BoardProps, DragSource } from './Board.types'
import { opOf, titleOf, stepPlace, chatChipOf } from './Board.utils'
import { DragLayer } from './parts/DragLayer'

/**
 * Открытый лист трекера (ADR 0289): недели или канбан - по его шаблону. Здесь живёт то, что у
 * шаблонов общее: перетаскивание, сдвиг на шаг из меню и клавиш и показ найденной карточки - части
 * доски берут их из контекста.
 */
export const Board = ({ list }: BoardProps) => {
  const { apply } = useTrackerActions()
  const root = useRef<HTMLDivElement | null>(null)
  const latest = useRef({ list, apply })
  const now = useNow(true, DAY_TICK_MS)
  const neighbours = useMemo(() => neighboursOf(list), [list])
  const today = new Date(now).setHours(0, 0, 0, 0)
  const reveal = useBoardReveal(list, root)
  const { drag, press } = useBoardDrag(neighbours, root, (source, drop) => {
    // Карточка или группа в поле чата - чипом (ADR 0113, 0230): на чипе заголовок, модели - ссылка
    // и текст карточки или ссылка на группу с её задачами.
    const chip = drop.kind === 'chat' ? chatChipOf(list, source.id) : null

    if (drop.kind === 'place') void apply(opOf(source, drop.place))
    else if (chip) dropIntoChat(drop.zone, chip)
  })

  useEffect(() => {
    latest.current = { list, apply }
  })

  const moveBy = useCallback((source: DragSource, delta: -1 | 1) => {
    const place = stepPlace(latest.current.list, source, delta)

    if (place) void latest.current.apply(opOf(source, place))
  }, [])
  const draggingId = drag?.source.id ?? null
  const overId = drag?.over ?? null
  // Рука едет - меняется только призрак: сотни карточек доски не перерисовываются на каждый пиксель.
  const board = useMemo<BoardContextValue>(
    () => ({ press, draggingId, overId, reveal, today, moveBy }),
    [press, draggingId, overId, reveal, today, moveBy],
  )

  return (
    <BoardContext value={board}>
      <div ref={root} className={styles.board}>
        {list.template === 'week' ? <WeekBoard list={list} /> : <KanbanBoard list={list} />}
      </div>
      {drag && <DragLayer drag={drag} title={titleOf(list, drag.source)} />}
    </BoardContext>
  )
}
