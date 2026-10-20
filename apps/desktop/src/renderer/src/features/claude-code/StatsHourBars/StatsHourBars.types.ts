import type { ChartSeries } from '../StatsLineChart/StatsLineChart.types'

export type StatsHourBarsProps = {
  /** Все 24 часа, полночь первой: тихие тоже - день держит форму. */
  values: readonly number[]
  /** Цифра на верху шкалы. */
  top: number
  /** Часы, которые горят самыми занятыми. */
  peaks: readonly number[]
  /** Цифра на шкале: «30m», «250M». */
  scale: (value: number) => string
  /** Что говорит час под рукой: «09:00 · 1h 00m · busiest hour of the day». */
  tip: (hour: number, value: number) => string
  /** О чём столбики - для скринридера. */
  label: string
  series: ChartSeries
}
