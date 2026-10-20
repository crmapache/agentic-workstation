import type { StatsView } from '@shared/claude-stats'

import type { DressedGroup } from '../stats.types'
import type { useOverview } from './StatsOverview.hooks'

/** Все цифры обзора для диапазона (useOverview). */
export type Overview = ReturnType<typeof useOverview>

export type StatsOverviewProps = {
  view: StatsView
  groups: readonly DressedGroup[]
}

/** Плитка или карточка обзора: все цифры диапазона уже посчитаны. */
export type OverviewPartProps = { overview: Overview }

/** Тон полосы инструмента: чтение, правка, команда, агент, MCP. */
export type ToolTone = 'neutral' | 'edit' | 'command' | 'agent' | 'mcp'

/** Карточка токенов: ещё и идёт ли первое чтение транскриптов. */
export type TokensCardProps = OverviewPartProps & { reading: boolean }

export type ShareBarProps = {
  /** Доля: 0..1. */
  share: number
  /** Тон заливки - класс модуля обзора. */
  className?: string | undefined
  bare?: boolean
}

/** Недавно заработанное: ещё и с какого дня книга считает - для пустой карточки. */
export type EarnedLatelyProps = OverviewPartProps & { since: number }

export type CalendarCardProps = { view: StatsView }
