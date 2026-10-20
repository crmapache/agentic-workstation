/** Ряд графика: часы в панели или токены - разные роли --color-chart-*. */
export type ChartSeries = 'time' | 'tokens'

export type StatsLineChartProps = {
  dates: readonly string[]
  /** Цифра на день, в шаг с dates. */
  values: readonly number[]
  /** О чём график - для скринридера. */
  label: string
  /** Ниже этого шкала не опускается: тихий диапазон не рисуется занятым. */
  floor: number
  /** Цифра на шкале: «5h», «500M». */
  tick: (value: number) => string
  /** Цифра дня под рукой: «13h 32m», «2 794M tokens». */
  tip: (value: number) => string
  series: ChartSeries
}
