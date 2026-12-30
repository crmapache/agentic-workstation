import { useCallback } from 'react'

import { useLayoutStore } from '../../state/layout.store'
import type { ShowCard } from '../../state/show-card.context'
import { useActiveProject } from '../../state/workspace.queries'
import { useTrackerStore } from '../../features/tracker/tracker.store'

/**
 * Показать карточку на доске активного проекта (ADR 0313): середина окна - трекер, вкладка - лист
 * карточки, доска листает к ней сама (useBoardReveal). Чат остаётся на месте.
 */
export const useShowCardOnBoard = (): ShowCard => {
  const projectPath = useActiveProject()?.rootPath

  return useCallback(
    ({ id, listId }) => {
      if (!projectPath) return

      useTrackerStore.getState().pointOut(projectPath, listId, id)
      useLayoutStore.getState().showMainView('tracker')
    },
    [projectPath],
  )
}
