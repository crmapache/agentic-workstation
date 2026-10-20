import { useTranslation } from 'react-i18next'

import { filterGroups } from '../achievements.utils'
import { useStatsStore } from '../stats.store'
import styles from './AchievementsScreen.module.scss'
import type { AchievementsScreenProps } from './AchievementsScreen.types'
import { AchievementCard } from './parts/AchievementCard'
import { AchievementsSummary } from './parts/AchievementsSummary'

/**
 * Все ачивки за вкладкой статистики, по группам, как их искал бы человек: привычка, часы,
 * код, инструменты, всё вокруг панели. Закрытая нарисована тихо, а не спрятана: знать, что
 * есть взять, - половина того, зачем этот экран.
 */
export const AchievementsScreen = ({ groups, today }: AchievementsScreenProps) => {
  const { t } = useTranslation()
  const filter = useStatsStore((store) => store.filter)
  const shown = filterGroups(groups, filter)

  return (
    <div className={styles.achievementsScreen}>
      <AchievementsSummary groups={groups} />
      {shown.length === 0 && (
        <span className={styles.empty}>
          {t(
            filter === 'earned'
              ? 'claudeCode.stats.achievements.emptyEarned'
              : 'claudeCode.stats.achievements.emptyAll',
          )}
        </span>
      )}
      {shown.map((group) => (
        <section key={group.id} className={styles.group}>
          <div className={styles.groupHead}>
            <span className={styles.groupName}>
              {t(`claudeCode.stats.achievements.groups.${group.id}.name`)}
            </span>
            <span className={styles.groupNote}>
              {t(`claudeCode.stats.achievements.groups.${group.id}.note`)}
            </span>
          </div>
          <div className={styles.grid}>
            {group.items.map((item) => (
              <AchievementCard key={item.id} item={item} today={today} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
