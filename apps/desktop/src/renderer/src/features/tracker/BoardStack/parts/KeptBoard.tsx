import { Activity } from 'react'

import type { KeptBoardProps } from '../BoardStack.types'
import { Board } from '../../Board/Board'
import { useTrackerBoard } from '../../../../state/tracker.queries'

/**
 * Одна доска стопки. Спрятанную держит Activity: разметка и прокрутка остаются, эффекты стоят, а
 * перемены рисуются в простое. Подписка на доску - снаружи Activity: внутри она бы снялась, кэш через
 * пять минут выбросил бы данные, и доска собралась бы заново.
 */
export const KeptBoard = ({ project, listId, isShown }: KeptBoardProps) => {
  const { data: board } = useTrackerBoard(project)
  const list = board?.lists.find((one) => one.id === listId)

  return <Activity mode={isShown ? 'visible' : 'hidden'}>{list && <Board list={list} />}</Activity>
}
