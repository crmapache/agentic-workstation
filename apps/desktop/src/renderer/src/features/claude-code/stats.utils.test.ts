import { it, expect, describe } from 'vitest'

import type { Conversation } from '@shared/claude'
import type { StatsDay, StatsView, AchievementState } from '@shared/claude-stats'
import { STATS_MAX_FIELDS, STATS_SUM_FIELDS } from '@shared/claude-stats'

import { dress, closest, paintOf, dressAll, summarize, progressOf } from './achievements.utils'
import { stripItems } from './panel-tabs.utils'
import { tokenScale, durationDelta, durationTight, groupThousands } from './stats-format.utils'
import {
  rangeOf,
  daysTile,
  timeTile,
  bestStreak,
  projectRows,
  currentStreak,
} from './stats-range.utils'
import { heatMap, dayHours, workRuns, heatLevel, tokenSeries } from './stats-series.utils'

const day = (date: string, change: Partial<StatsDay> = {}): StatsDay => {
  const counts = Object.fromEntries(
    [...STATS_SUM_FIELDS, ...STATS_MAX_FIELDS].map((name) => [name, 0]),
  )

  return {
    ...(counts as Record<(typeof STATS_SUM_FIELDS)[number], number> &
      Record<(typeof STATS_MAX_FIELDS)[number], number>),
    date,
    minutes: 0,
    hours: Array.from({ length: 24 }, () => 0),
    filesTouched: 0,
    ranOutFiveHour: 0,
    cost: 0,
    tools: {},
    models: {},
    ...change,
  }
}

const view = (change: Partial<StatsView> = {}): StatsView => ({
  today: '2026-10-19',
  since: 0,
  projectKey: 'p-a',
  projects: [],
  days: [],
  tokens: {},
  tokensReading: false,
  achievements: [],
  ...change,
})

describe('диапазоны и плитки', () => {
  it('«всё время» начинается с первого записанного дня; время - против прошлого отрезка', () => {
    const stats = view({
      days: [day('2026-10-12', { minutes: 30 }), day('2026-10-18', { minutes: 90, turns: 2 })],
      projects: [{ key: 'p-a', name: 'alpha', minutes: { '2026-10-18': 90 } }],
    })

    expect(rangeOf(stats, 'all')).toMatchObject({ from: '2026-10-12', days: 8 })

    const week = rangeOf(stats, '7d')

    expect(timeTile(stats, week)).toMatchObject({ minutes: 90, delta: 60, projects: 1 })
    expect(daysTile(stats, week)).toMatchObject({ active: 1, streak: 1, best: 1 })
  })

  it('серии: лучшая и та, что доходит до вчера', () => {
    const dates = ['2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18']

    expect(bestStreak(dates)).toBe(4)
    expect(currentStreak(dates, '2026-10-19')).toBe(4)
    expect(currentStreak(dates, '2026-10-21')).toBe(0)
  })

  it('часы по проектам могут сложиться в больше, чем длится день', () => {
    const stats = view({
      projects: [
        { key: 'p-a', name: 'alpha', minutes: { '2026-10-19': 60 } },
        { key: 'p-b', name: 'beta', minutes: { '2026-10-19': 45 } },
      ],
    })
    const rows = projectRows(stats, rangeOf(stats, '1d'))

    expect(rows.map((row) => [row.name, row.minutes, row.current])).toEqual([
      ['alpha', 60, true],
      ['beta', 45, false],
    ])
  })
})

describe('ряды и календарь', () => {
  it('рекорд часа делят все часы, что до него дотянулись', () => {
    const hours = Array.from({ length: 24 }, (_, hour) =>
      hour === 9 || hour === 15 ? 60 : hour === 10 ? 12 : 0,
    )
    const stats = view({ days: [day('2026-10-19', { minutes: 132, hours })] })

    expect(dayHours(stats, rangeOf(stats, '1d'))).toMatchObject({
      peaks: [9, 15],
      first: 9,
      last: 15,
    })
  })

  it('среднее токенов - с первого дня, который знают транскрипты', () => {
    const stats = view({ tokens: { '2026-10-18': [100, 0], '2026-10-19': [300] } })
    const series = tokenSeries(stats, rangeOf(stats, '30d'))

    expect(series.total).toBe(400)
    expect(series.average).toEqual({ tokens: 200, from: '2026-10-18', days: 2 })
    expect(series.busiest).toEqual({ date: '2026-10-19', value: 300 })
  })

  it('календарь кончается воскресеньем этой недели; ступени - четверти самого занятого дня', () => {
    const weeks = heatMap(view({ days: [day('2026-10-19', { minutes: 100 })] }), 2)

    expect(weeks[0]?.[0]?.date).toBe('2026-10-19')
    expect(weeks[0]?.[6]).toMatchObject({ date: '2026-10-25', ahead: true })
    expect([
      heatLevel(0, 100),
      heatLevel(25, 100),
      heatLevel(26, 100),
      heatLevel(100, 100),
    ]).toEqual([0, 1, 2, 4])
  })

  it('когда работаешь: соседние дни и часы, тихие края обрезаны', () => {
    const hours = Array.from({ length: 24 }, (_, hour) => (hour >= 10 && hour < 13 ? 60 : 0))
    const runs = workRuns([
      day('2026-10-14', { minutes: 180, hours }),
      day('2026-10-15', { minutes: 180, hours }),
    ])

    expect(runs).toEqual({ days: { start: 2, length: 2 }, hours: { start: 10, length: 3 } })
    expect(workRuns([])).toBeNull()
  })
})

describe('ачивки на экране', () => {
  const state = (change: Partial<AchievementState>): AchievementState => ({
    id: 'steady-hand',
    tier: 0,
    steps: 5,
    value: 0,
    target: 3,
    line: null,
    earned: {},
    ...change,
  })

  it('полоса - от взятой планки к следующей; лестница по одному - доля от целого', () => {
    expect(progressOf(10, 14, 7)).toBeCloseTo(3 / 7)
    expect(progressOf(1, 2, 1)).toBe(0.5)
    expect(progressOf(99, null, 60)).toBe(1)
  })

  it('короткая лестница, пройденная целиком, - краска верхнего тира', () => {
    expect(paintOf(3, 3)).toBe(5)
    expect(paintOf(1, 1)).toBe(5)
    expect(paintOf(2, 5)).toBe(2)
    expect(paintOf(0, 3)).toBe(0)
  })

  it('сводка: законченные, взятые и ступени по длине лестниц; ближайшая - по доле', () => {
    const groups = dressAll([
      state({ tier: 5, value: 70, target: null, line: 60 }),
      state({ id: 'forked', tier: 1, steps: 1, value: 1, target: null, line: 1 }),
      state({ id: 'quarter', tier: 1, value: 20, target: 21, line: 7 }),
      state({ id: 'thanks', tier: 1, steps: 2, value: 1, target: 2, line: 1 }),
    ])
    const summary = summarize(groups)

    expect(summary).toMatchObject({ completed: 2, earned: 4, total: 46 })
    expect(closest(groups)?.id).toBe('quarter')
    expect(dress(state({ tier: 9 })).tier).toBe(5)
  })
})

describe('полоса вкладок', () => {
  const chat = (id: string, groupId = id) => ({ id, groupId, projectPath: '/p' }) as Conversation

  it('вкладка панели встаёт между группами, а не внутрь группы', () => {
    const items = stripItems(
      [chat('a'), chat('a2', 'a'), chat('b')],
      [{ id: 'panel:statistics', kind: 'statistics', projectPath: '/p', at: 1 }],
    )

    expect(items.map((item) => item.id)).toEqual(['a', 'a2', 'panel:statistics', 'b'])
  })
})

describe('цифры словами', () => {
  it('тысячи, часы, токены на шкале', () => {
    expect(groupThousands(1284)).toBe('1 284')
    expect(durationTight(174)).toBe('2.9h')
    expect(durationDelta(-45)).toBe('-45m')
    expect(tokenScale(1_500_000_000)).toBe('1.5B')
  })
})
