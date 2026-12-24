import { it, expect, describe } from 'vitest'

import type { StatsModelRow, StatsProjectRow, StatsCalendarDay } from '@shared/statistics'

import { rangeOf } from '../statistics-period.utils'
import { PRESENCE_DAYS_FOR_CALENDAR } from './StatisticsView.constants'
import {
  modelRows,
  whereRows,
  projectRows,
  periodLabelOf,
  calendarMetricOf,
} from './StatisticsView.utils'

const day = (index: number, presenceMinutes: number): StatsCalendarDay => ({
  day: `2026-10-${String(index + 1).padStart(2, '0')}`,
  start: index,
  presenceMinutes,
  tokens: 1000,
  prompts: 1,
})

const project = (path: string | null, tokens: number): StatsProjectRow => ({
  project: path,
  tokens,
  cost: tokens / 1000,
  agentLinesAdded: 10,
  agentLinesRemoved: 0,
  agentWorkMs: 60_000,
})

const model = (
  id: string,
  family: StatsModelRow['family'],
  provider: StatsModelRow['provider'] = 'claude',
): StatsModelRow => ({
  provider,
  model: id,
  family,
  tokens: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 },
  cost: 1,
  answers: 1,
})

describe('правила вида статистики', () => {
  it('календарь по присутствию - только когда его набралось на две недели', () => {
    const few = Array.from({ length: 30 }, (_, index) => day(index, index < 3 ? 40 : 0))
    const enough = Array.from({ length: 30 }, (_, index) =>
      day(index, index < PRESENCE_DAYS_FOR_CALENDAR ? 40 : 0),
    )

    expect(calendarMetricOf(null, few)).toBe('tokens')
    expect(calendarMetricOf(null, enough)).toBe('presence')
    // Выбор человека важнее подсказки.
    expect(calendarMetricOf('presence', few)).toBe('presence')
  })

  it('проект без токенов в рейтинг токенов не попадает, текущий отмечен', () => {
    const rows = projectRows(
      [project('/p/a', 500), project('/p/empty', 0), project(null, 20)],
      '/p/a',
      'Other folders',
      (tokens) => String(tokens),
    )

    expect(rows.map((row) => row.label)).toEqual(['a', 'Other folders'])
    expect(rows[0]?.current).toBe(true)
    expect(rows[1]?.current).toBe(false)
  })

  it('модель - по семье из отчёта, провайдер и полное имя - в подсказке; не Claude - как есть', () => {
    const rows = modelRows(
      [
        model('claude-3-5-haiku-20241022', 'haiku'),
        model('<synthetic>', 'other'),
        model('gpt-6-sol', 'other', 'codex'),
        model('gpt-6-sol', 'other', 'opencode'),
      ],
      () => '',
      (provider) => provider.toUpperCase(),
    )

    expect(rows.map((row) => row.label)).toEqual([
      'Haiku 3.5',
      '<synthetic>',
      'gpt-6-sol',
      'gpt-6-sol',
    ])
    expect(rows[0]?.hint).toBe('CLAUDE · claude-3-5-haiku-20241022')
    expect(rows[2]?.hint).toBe('CODEX · gpt-6-sol')
    // Одна модель у двух провайдеров - две строки со своими ключами.
    expect(new Set(rows.map((row) => row.key)).size).toBe(4)
  })
})

describe('whereRows', () => {
  const projects = [
    { project: '/p/a', presenceMinutes: 60, prompts: 3 },
    { project: '/p/b', presenceMinutes: 20, prompts: 40 },
    { project: '/p/c', presenceMinutes: 20, prompts: 5 },
    { project: null, presenceMinutes: 0, prompts: 1 },
  ]
  const ownerOf = (path: string) => ({
    avatar: { initials: 'X', tone: 0 as const },
    name: path.slice(3),
  })
  const names = (order: 'time' | 'messages') =>
    whereRows(projects, order, '/p/b', ownerOf).map((row) => row.owner?.name ?? 'other')

  it('стоят по выбранному числу, равные - по второму', () => {
    expect(names('time')).toEqual(['a', 'b', 'c', 'other'])
    expect(names('messages')).toEqual(['b', 'c', 'a', 'other'])
  })

  it('полоса весит выбранное число, открытый проект отмечен', () => {
    const rows = whereRows(projects, 'messages', '/p/b', ownerOf)

    expect(rows.map((row) => row.weight)).toEqual([40, 5, 3, 1])
    expect(rows.map((row) => row.current)).toEqual([true, false, false, false])
  })
})

describe('periodLabelOf', () => {
  const now = new Date('2026-11-14T10:00:00').getTime()
  const words = { range: (from: string, to: string) => `${from} - ${to}` }
  const picked = (text: string) => new Date(`${text}T00:00:00`).getTime()

  it('сутки - днём недели и датой, и сегодня тоже: «сегодня» говорит кнопка Today', () => {
    expect(periodLabelOf('day', rangeOf('day', now, null), words)).toBe('Sat, Nov 14')
    expect(periodLabelOf('day', rangeOf('day', now, picked('2026-11-13')), words)).toBe(
      'Fri, Nov 13',
    )
    expect(periodLabelOf('day', rangeOf('day', now, picked('2026-11-10')), words)).toBe(
      'Tue, Nov 10',
    )
  })

  it('7 дней - отрезком дат, прошлый год - с годом', () => {
    expect(periodLabelOf('week', rangeOf('week', now, null), words)).toBe('Nov 8 - Nov 14')
    expect(periodLabelOf('day', rangeOf('day', now, picked('2025-12-31')), words)).toBe(
      'Wed, Dec 31, 2025',
    )
  })
})
