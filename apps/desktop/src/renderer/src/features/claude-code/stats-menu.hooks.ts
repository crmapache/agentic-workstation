import { useClaudeCodeStore } from './claude-code.store'
import { usePanelTabActions, useAchievementsCount } from './stats.queries'
import { useStatsStore } from './stats.store'

/**
 * Строка Statistics в корне меню: справа - «27/46» (ачивки, где взята хоть одна планка),
 * нажатие открывает вкладку статистики в полосе - на обзоре, а меню закрывается: график за
 * месяц хочет всю панель, а не лист в 360 пикселей.
 */
export const useStatisticsRow = (projectId: string) => {
  const closeMenu = useClaudeCodeStore((store) => store.closeMenu)
  const setScreen = useStatsStore((store) => store.setScreen)
  const { openPanelTab } = usePanelTabActions()
  const hint = useAchievementsCount(projectId, true)

  const open = () => {
    closeMenu()
    setScreen('overview')
    void openPanelTab(projectId, 'statistics')
  }

  return { hint, open }
}
