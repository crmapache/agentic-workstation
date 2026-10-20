import type { StatsView } from '@shared/claude-stats'

export type StatsHeatmapProps = {
  view: StatsView
  /** «Most of your work lands Tue-Thu, between 10:00 and 13:00.» */
  sentence: string
}

/** День календаря под рукой. */
export type HeatDay = { date: string; minutes: number }
