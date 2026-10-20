import type { AchievementId } from '@shared/claude-stats'

export type AchievementBadgeProps = {
  id: AchievementId
  /** Краска тира: 0 - закрыта, 1..5 - лестница тиров (achievements.utils paintOf). */
  paint: number
}
