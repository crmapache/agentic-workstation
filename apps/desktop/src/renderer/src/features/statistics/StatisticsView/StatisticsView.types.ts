import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

import type { StatsTokens, StatsScanProgress } from '@shared/statistics'

import type {
  RankedRow,
  Comparison,
  BucketLabels,
  ChartBuckets,
  StatisticsData,
  StatisticsRange,
} from '../statistics.types'
import type { ProjectOwner } from '../../../state/project-avatar.types'

/** О чём «?»: вид целиком или его раздел. */
export type HelpTopic =
  'page' | 'overview' | 'code' | 'time' | 'where' | 'habits' | 'tokens' | 'scenarios' | 'tools'

export type StatisticsHelpProps = { topic: HelpTopic }

/** Раздел вида: числа периода, шаги графиков и их подписи (собраны один раз на весь вид). */
export type SectionProps = { data: StatisticsData; chart: ChartBuckets; labels: BucketLabels }

export type StatisticsPageProps = { data: StatisticsData }

export type ScanProgressProps = { scan: StatsScanProgress }

export type OverviewTileProps = {
  title: string
  icon: LucideIcon
  /** Главное число плитки, уже для людей. */
  value: string
  /** Единица после числа мелко: «lines changed», «tokens». */
  unit?: string | undefined
  /** Сравнение с прошлым: текущее и прошлое число; previous null - не сравниваем. */
  compare: { current: number; previous: number | null; format: (value: number) => string }
  comparison: Comparison
  children?: ReactNode
}

export type DeltaMarkProps = Pick<OverviewTileProps, 'compare' | 'comparison'>

/** Сведение раздела: подпись тише, число ярче. */
export type Fact = { key: string; label: string; value: string }

export type FactGridProps = { facts: readonly Fact[] }

export type RankedListProps = {
  title: string
  rows: readonly RankedRow[]
  /** Строк нет: короткое состояние вместо списка. */
  emptyLabel: string
}

/** Строка «Where you work»: чей проект, сколько человек в нём был и писал, вес полосы. */
export type WhereRow = {
  key: string
  /** Значок и имя; undefined - папка вне проектов. */
  owner: ProjectOwner | undefined
  /** Полный путь - подсказкой к имени. */
  path: string | undefined
  /** Открытый сейчас проект - ярче. */
  current: boolean
  presenceMinutes: number
  prompts: number
  /** Число выбранного порядка: по нему строка стоит и рисует полосу. */
  weight: number
}

export type WhereListProps = { rows: readonly WhereRow[] }

export type CacheShareProps = { tokens: StatsTokens }

/** Слова подписи периода в шапке - из i18n: пакет дат их не знает. */
export type PeriodWords = {
  range: (from: string, to: string) => string
}

/** Границы периода, по которым листают, и начало данных - раньше листать некуда. */
export type StatisticsNavigatorProps = { range: StatisticsRange; dataStart: number | null }

export type StatisticsFiltersProps = StatisticsNavigatorProps
