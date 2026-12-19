import { useIpcEvent } from '../../lib/ipc.hooks'
import { useLayoutStore } from '../../state/layout.store'
import { useTrackerStore } from './tracker.store'

/**
 * Окно карточки по кнопке уведомления (ADR 0243): главный процесс уже открыл проект карточки
 * вкладкой, окну - вид трекера, вкладка проекта трекера с карточкой и окно самой карточки.
 * Подписка одна на окно (MainProcessSync).
 */
export const useTrackerRevealSync = () => {
  useIpcEvent('tracker:reveal', ({ projectPath, trackerProjectId, cardId }) => {
    const tracker = useTrackerStore.getState()

    tracker.setActive(projectPath, trackerProjectId)
    tracker.edit({ kind: 'card', cardId })
    useLayoutStore.getState().showMainView('tracker')
  })
}
