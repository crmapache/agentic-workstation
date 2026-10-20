import { useMemo } from 'react'

import type { StatsView } from '@shared/claude-stats'

import { closest, summarize, recentlyEarned } from '../achievements.utils'
import {
  rangeOf,
  daysTile,
  timeTile,
  toolRows,
  factsTile,
  filesTile,
  outputTile,
  projectRows,
} from '../stats-range.utils'
import { dayHours, dayTokens, hoursSeries, tokenSeries } from '../stats-series.utils'
import { RECENT_EARNED } from '../stats.constants'
import type { RangeKey, DressedGroup } from '../stats.types'

/**
 * Все цифры обзора для выбранного диапазона - разом и до следующих данных или смены
 * диапазона: переключение 7/30/всё - арифметика над днями, без похода в главный процесс.
 */
export const useOverview = (view: StatsView, key: RangeKey, groups: readonly DressedGroup[]) =>
  useMemo(() => {
    const range = rangeOf(view, key)

    return {
      range,
      oneDay: key === '1d',
      time: timeTile(view, range),
      days: daysTile(view, range),
      output: outputTile(view, range),
      hours: hoursSeries(view, range),
      dayHours: dayHours(view, range),
      tokens: tokenSeries(view, range),
      dayTokens: dayTokens(view, range),
      tools: toolRows(view, range),
      projects: projectRows(view, range),
      files: filesTile(view, range),
      facts: factsTile(view, range),
      summary: summarize(groups),
      nearest: closest(groups),
      recent: recentlyEarned(groups, RECENT_EARNED),
    }
  }, [view, key, groups])
