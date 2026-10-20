import type { DressedGroup, DressedAchievement } from '../stats.types'

export type AchievementsScreenProps = {
  groups: readonly DressedGroup[]
  /** Сегодня - в имени файла картинки. */
  today: string
}

export type AchievementCardProps = {
  item: DressedAchievement
  today: string
}

export type AchievementsSummaryProps = { groups: readonly DressedGroup[] }
