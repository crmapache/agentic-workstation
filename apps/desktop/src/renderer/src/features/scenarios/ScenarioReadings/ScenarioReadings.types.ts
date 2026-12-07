import type { LucideIcon } from 'lucide-react'

/**
 * Показание прибора: подпись и значение («active 4m 12s», «tokens 120k»). icon - знак показания в
 * столбике (layout column): подпись тогда уходит в подсказку и в имя знака для скринридера.
 */
export type ScenarioReading = {
  key: string
  label: string
  value: string
  icon?: LucideIcon | undefined
}

/** row - строкой с подписями (окно прогона), column - столбиком со знаками (строка очереди). */
export type ScenarioReadingsLayout = 'row' | 'column'

export type ScenarioReadingsProps = {
  readings: readonly ScenarioReading[]
  layout?: ScenarioReadingsLayout | undefined
}

export type ReadingProps = { reading: ScenarioReading; layout: ScenarioReadingsLayout }
