import clsx from 'clsx'

import { ACHIEVEMENT_ICONS } from '../achievements.constants'
import { BADGE_ICON_SIZE, BADGE_ICON_STROKE } from './AchievementBadge.constants'
import styles from './AchievementBadge.module.scss'
import type { AchievementBadgeProps } from './AchievementBadge.types'

/**
 * Значок ачивки в круглой плашке тона её тира: краска - из лестницы тиров
 * (--color-tier-*), закрытая - тихая. Тот же значок на карточке ачивки и в «недавно
 * заработанном».
 */
export const AchievementBadge = ({ id, paint }: AchievementBadgeProps) => {
  const Icon = ACHIEVEMENT_ICONS[id]

  return (
    <span className={clsx(styles.achievementBadge, styles[`paint${paint}`])}>
      <Icon size={BADGE_ICON_SIZE} strokeWidth={BADGE_ICON_STROKE} aria-hidden />
    </span>
  )
}
