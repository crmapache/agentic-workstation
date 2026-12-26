import { memo } from 'react'

import { useTrackerStore } from '../tracker.store'
import { useBoardStart } from './KanbanBoard.hooks'
import styles from './KanbanBoard.module.scss'
import type { KanbanBoardProps } from './KanbanBoard.types'
import { FoldedColumn } from './parts/FoldedColumn'
import { KanbanColumn } from './parts/KanbanColumn'
import { NewColumn } from './parts/NewColumn'

/**
 * Канбан (ADR 0289, вариант B прототипа): доска ростом с вид, каждая колонка листается сама, а
 * «Add task» внизу колонки всегда на виду. Любую колонку можно свернуть в полоску со счётом: на неё
 * бросают карточку, нажатие раскрывает. Колонок больше, чем видно, - доска листается вбок.
 */
export const KanbanBoard = memo(({ list }: KanbanBoardProps) => {
  const row = useBoardStart(list)
  const folded = useTrackerStore((state) => state.folded)
  const fold = useTrackerStore((state) => state.fold)

  return (
    <div ref={row} className={styles.board} data-columns={list.id} data-board-scroll="">
      {list.groups.map((column) =>
        folded[column.id] ? (
          <FoldedColumn key={column.id} column={column} onOpen={() => fold(column.id, false)} />
        ) : (
          <KanbanColumn key={column.id} column={column} />
        ),
      )}
      <NewColumn listId={list.id} />
    </div>
  )
})

KanbanBoard.displayName = 'KanbanBoard'
