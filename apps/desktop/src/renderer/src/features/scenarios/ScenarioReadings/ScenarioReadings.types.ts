/**
 * Показание прибора: подпись и значение («active 4m 12s», «tokens 120k»). unit - слово после
 * значения в строке значений (layout line): «61.0M tokens» - без него число токенов не отличить.
 */
export type ScenarioReading = {
  key: string
  label: string
  value: string
  unit?: string | undefined
}

/**
 * row - строкой с подписями (окно прогона); line - одни значения через точку, подписи - в
 * подсказке (строка и шапка очереди, ADR 0231): «1:00:02 · 61.0M tokens · $36.24».
 */
export type ScenarioReadingsLayout = 'row' | 'line'

export type ScenarioReadingsProps = {
  readings: readonly ScenarioReading[]
  layout?: ScenarioReadingsLayout | undefined
  /** Значения ярче: итог очереди в её шапке - главное число строки, а не тихая подробность. */
  strong?: boolean | undefined
}

export type ReadingProps = { reading: ScenarioReading }

export type ReadingsLineProps = { readings: readonly ScenarioReading[]; strong: boolean }
