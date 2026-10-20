import { useTranslation } from 'react-i18next'

import { Card } from '@amazing-ide/ui/Card'

import styles from '../StatsOverview.module.scss'
import type { EarnedLatelyProps } from '../StatsOverview.types'
import { noteText } from '../../achievement-words.utils'
import { ROMAN } from '../../achievements.constants'
import { paintOf } from '../../achievements.utils'
import { dayOf } from '../../stats-dates.utils'
import { longDate } from '../../stats-format.utils'
import { useStatsStore } from '../../stats.store'
import { AchievementBadge } from '../../AchievementBadge/AchievementBadge'

/**
 * Недавно заработанное: последние тиры, по одному на ачивку, с тем, за что дан тир (за
 * планку, а не за цифру сейчас). Пусто - когда придут первые и с какого дня идёт счёт.
 */
export const EarnedLately = ({ overview, since }: EarnedLatelyProps) => {
  const { t } = useTranslation()
  const setScreen = useStatsStore((store) => store.setScreen)

  const handleSeeAll = () => setScreen('achievements')

  return (
    <Card
      size="sm"
      title={t('claudeCode.stats.earned.title')}
      actions={
        <button type="button" className={styles.link} onClick={handleSeeAll}>
          {t('claudeCode.stats.tiles.seeAll')}
        </button>
      }>
      {overview.recent.length === 0 ? (
        // Целая фраза, а не подпись цифры: переносится, а не режется (и не распирает
        // узкую панель полосой прокрутки вбок).
        <span className={styles.footNote}>
          {t('claudeCode.stats.earned.none', {
            date: longDate(since > 0 ? dayOf(since) : overview.range.to),
          })}
        </span>
      ) : (
        <div className={styles.recent}>
          {overview.recent.map(({ item, tier }) => {
            const name = t(`claudeCode.stats.achievements.items.${item.id}.name`)

            return (
              <span key={item.id} className={styles.recentCard}>
                <AchievementBadge id={item.id} paint={paintOf(tier, item.steps)} />
                <span className={styles.recentText}>
                  <span className={styles.recentName}>
                    {item.steps === 1
                      ? name
                      : t('claudeCode.stats.earned.name', { name, tier: ROMAN[tier] ?? '' })}
                  </span>
                  <span className={styles.recentNote}>{noteText(item, t)}</span>
                </span>
              </span>
            )
          })}
        </div>
      )}
    </Card>
  )
}
