import { useState } from 'react'

import { isMainShown, useLayoutStore } from '../../../state/layout.store'
import { useWorkspace } from '../../../state/workspace.queries'
import type { BoardRef } from './BoardStack.types'
import { openedBoards } from './BoardStack.utils'

/**
 * Доски, которые человек уже видел, вместе с их проектами. Пока трекер спрятан, новых не заводим:
 * иначе проход по проектам в редакторе построил бы доску каждого. Проект закрыли - его досок нет, а у
 * открытого заново другой id, и доска начинается с начала.
 */
export const useOpenedBoards = (shown: BoardRef | null) => {
  const { data } = useWorkspace()
  const isOnScreen = useLayoutStore(
    (state) => state.main.activeViewId === 'tracker' && isMainShown(state),
  )
  const [opened, setOpened] = useState<readonly BoardRef[]>([])
  const projects = data?.projects ?? []
  const boards = openedBoards(
    opened,
    isOnScreen ? shown : null,
    projects.map(({ id }) => id),
  )

  if (boards !== opened) setOpened(boards)

  return boards.flatMap((board) => {
    const project = projects.find(({ id }) => id === board.projectId)

    return project ? [{ ...board, project }] : []
  })
}
