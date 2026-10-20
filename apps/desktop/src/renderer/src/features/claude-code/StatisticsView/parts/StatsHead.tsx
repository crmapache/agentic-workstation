import { useMemo } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@amazing-ide/ui/IconButton'
import { Tabs } from '@amazing-ide/ui/Tabs'

import { FILTERS } from '../StatisticsView.constants'
import styles from '../StatisticsView.module.scss'
import type { StatsHeadProps } from '../StatisticsView.types'
import { summarize } from '../../achievements.utils'
import { longDate } from '../../stats-format.utils'
import { rangeOf } from '../../stats-range.utils'
import { RANGE_KEYS } from '../../stats.constants'
import { useStatsStore } from '../../stats.store'
import { StatsShareButton } from '../../StatsShareButton/StatsShareButton'

/**
 * Шапка вкладки: на обзоре - «Statistics», что считается и за какой диапазон, кнопка
 * картинки и переключатель диапазона; на экране ачивок - шаг назад, сколько законченных и
 * пройденных ступеней, картинка и фильтр.
 */
export const StatsHead = ({ view, groups, screen }: StatsHeadProps) => {
  const { t } = useTranslation()
  const { range, setRange, screen: current, setScreen, filter, setFilter } = useStatsStore()
  const isAchievements = current === 'achievements' && groups !== null
  const hint = useMemo(() => {
    if (!view || !groups) return t('claudeCode.stats.counting')

    if (isAchievements) return t('claudeCode.stats.achievements.hint', summarize(groups))

    const { from } = rangeOf(view, range)

    return t('claudeCode.stats.hint', {
      scope: t('claudeCode.stats.scope', { count: Math.max(1, view.projects.length) }),
      range: t(`claudeCode.stats.rangeWords.${range}`, { date: longDate(from) }),
    })
  }, [view, groups, isAchievements, range, t])
  const ranges = RANGE_KEYS.map((key) => ({ id: key, label: t(`claudeCode.stats.ranges.${key}`) }))
  const filters = FILTERS.map((key) => ({ id: key, label: t(`claudeCode.stats.filters.${key}`) }))

  const handleBack = () => setScreen('overview')

  return (
    <div className={styles.head}>
      {isAchievements && (
        <IconButton
          icon={ArrowLeft}
          size="sm"
          label={t('claudeCode.stats.back')}
          onClick={handleBack}
        />
      )}
      <div className={styles.titles}>
        <span className={styles.title}>
          {t(isAchievements ? 'claudeCode.stats.achievementsTitle' : 'claudeCode.stats.title')}
        </span>
        <span className={styles.hint}>{hint}</span>
      </div>
      {view && (
        <StatsShareButton
          target={screen}
          name={`claude-code-${isAchievements ? 'achievements' : 'statistics'}-${view.today}`}
          label={t('claudeCode.stats.share.screen')}
        />
      )}
      {isAchievements ? (
        <Tabs
          label={t('claudeCode.stats.filterLabel')}
          items={filters}
          value={filter}
          onChange={setFilter}
        />
      ) : (
        <Tabs
          label={t('claudeCode.stats.rangeLabel')}
          items={ranges}
          value={range}
          onChange={setRange}
        />
      )}
    </div>
  )
}
