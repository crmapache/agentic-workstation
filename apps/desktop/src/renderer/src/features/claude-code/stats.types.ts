import type { AchievementId, AchievementGroupId } from '@shared/claude-stats'

/** Диапазон вкладки: сегодня, 7 дней, 30 дней, всё время. */
export type RangeKey = '1d' | '7d' | '30d' | 'all'

/** Диапазон дней: первый и последний включительно, сколько это календарных дней. */
export type StatsRange = { key: RangeKey; from: string; to: string; days: number }

/** Экран вкладки: обзор или ачивки за ним. */
export type StatsScreen = 'overview' | 'achievements'

/** Фильтр экрана ачивок. */
export type AchievementFilter = 'all' | 'earned' | 'progress'

/** В чём меряется ачивка - от этого зависит, как написана цифра. */
export type AchievementUnit = 'count' | 'days' | 'minutes' | 'lines'

/** Ачивка, одетая для экрана. */
export type DressedAchievement = {
  id: AchievementId
  unit: AchievementUnit
  /** 0 - закрыта; иначе взятый тир, до steps. */
  tier: number
  steps: number
  earned: boolean
  /** Сколько пройдено от взятой планки до следующей: 0..1, полная - брать нечего. */
  progress: number
  value: number
  target: number | null
  line: number | null
  earnedAt: Record<string, number>
}

export type DressedGroup = { id: AchievementGroupId; items: DressedAchievement[] }

/** Сводка экрана ачивок. */
export type AchievementSummary = {
  /** Хотя бы одна планка взята. */
  earned: number
  /** Взяты все планки - с этого экран начинает. */
  completed: number
  total: number
  /** Ступеней пройдено и всего - по числу планок каждой. */
  tiers: number
  tiersTotal: number
  /** Сколько ачивок стоит на каждой краске тира: 0 - закрытые, 1..5. */
  spread: number[]
}

/** Тир ачивки, взятый в момент at, - «недавно заработанное». */
export type EarnedTier = { item: DressedAchievement; tier: number; at: number }
