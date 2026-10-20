import { useStatsStore } from '../stats.store'
import { useOverview } from './StatsOverview.hooks'
import styles from './StatsOverview.module.scss'
import type { StatsOverviewProps } from './StatsOverview.types'
import { CalendarCard } from './parts/CalendarCard'
import { DetailTiles } from './parts/DetailTiles'
import { EarnedLately } from './parts/EarnedLately'
import { HoursCard } from './parts/HoursCard'
import { SummaryTiles } from './parts/SummaryTiles'
import { TokensCard } from './parts/TokensCard'

/**
 * Обзор статистики, как в ACC: плитки (время, дни, что получилось, ачивки), часы и токены по
 * дням (на одном дне - по часам), календарь работы, инструменты, проекты, файлы, разговоры и
 * модели, недавно заработанное. Всё - про машину целиком, по проектам - только часы.
 */
export const StatsOverview = ({ view, groups }: StatsOverviewProps) => {
  const range = useStatsStore((store) => store.range)
  const overview = useOverview(view, range, groups)

  return (
    <div className={styles.statsOverview}>
      <SummaryTiles overview={overview} />
      <HoursCard overview={overview} />
      <TokensCard overview={overview} reading={view.tokensReading} />
      <CalendarCard view={view} />
      <DetailTiles overview={overview} />
      <EarnedLately overview={overview} since={view.since} />
    </div>
  )
}
