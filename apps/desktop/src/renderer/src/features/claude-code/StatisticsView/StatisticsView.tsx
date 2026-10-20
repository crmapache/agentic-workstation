import { useRef, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { dressAll } from '../achievements.utils'
import { POSTER_SCREEN } from '../stats.constants'
import { useStatsView } from '../stats.queries'
import { useStatsStore } from '../stats.store'
import { AchievementsScreen } from '../AchievementsScreen/AchievementsScreen'
import { StatsOverview } from '../StatsOverview/StatsOverview'
import styles from './StatisticsView.module.scss'
import type { StatisticsViewProps } from './StatisticsView.types'
import { PosterPartsView } from './parts/PosterPartsView'
import { StatsHead } from './parts/StatsHead'

/**
 * Вкладка Statistics в полосе панели: все проекты машины вместе - за сегодня, неделю, месяц
 * или всё время, а за ней экран ачивок. Диапазон переключается здесь, без похода в главный
 * процесс; цифры перечитываются, когда книга меняется (событие claudeStats:changed).
 */
export const StatisticsView = ({ project }: StatisticsViewProps) => {
  const { t } = useTranslation()
  const screen = useRef<HTMLDivElement>(null)
  const { data: view } = useStatsView(project.id)
  const current = useStatsStore((store) => store.screen)
  const groups = useMemo(() => (view ? dressAll(view.achievements) : null), [view])

  return (
    <div ref={screen} className={styles.statisticsView} {...{ [POSTER_SCREEN]: '' }}>
      <StatsHead view={view} groups={groups} screen={screen} />
      <div className={styles.body}>
        {!view || !groups ? (
          <span className={styles.empty}>{t('claudeCode.stats.loading')}</span>
        ) : current === 'achievements' ? (
          <AchievementsScreen groups={groups} today={view.today} />
        ) : (
          <StatsOverview view={view} groups={groups} />
        )}
      </div>
      <PosterPartsView today={view?.today ?? ''} />
    </div>
  )
}
