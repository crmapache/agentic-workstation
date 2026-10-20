import { it, expect, describe } from 'vitest'

import type { RunSummary } from '@shared/claude-scenario-runs'

import {
  roadMood,
  bandCounts,
  isoWeekday,
  moneyLabel,
  spentToday,
  failureHint,
} from './scenarios-hub.utils'

const run = (id: string, startedAt: number, cost: number): RunSummary => ({
  id,
  scenarioId: 's',
  scenarioName: 'Nightly',
  scope: 'user',
  startedAt,
  finishedAt: 0,
  state: 'done',
  total: 1,
  done: 1,
  failure: '',
  cost,
  inputs: {},
  tokens: 0,
  idle: 0,
  rested: 0,
  restingSince: 0,
  stageTitle: '',
  at: '',
  asking: '',
  roadmap: [],
  starred: false,
  limit: null,
})

const noon = new Date(2026, 9, 19, 12, 0).getTime()
const lastNight = new Date(2026, 9, 18, 23, 30).getTime()
const morning = new Date(2026, 9, 19, 8, 0).getTime()

describe('сколько стоили сегодня', () => {
  it('только начатые с полуночи, идущий - по живой сводке', () => {
    const disk = [run('old', lastNight, 5), run('done', morning, 1.25), run('going', morning, 0.1)]
    const live = [run('going', morning, 0.5)]

    expect(spentToday(disk, live, noon)).toBeCloseTo(1.75)
  })

  it('деньги - двумя знаками', () => {
    expect(moneyLabel(0)).toBe('$0.00')
    expect(moneyLabel(1.237)).toBe('$1.24')
  })
})

describe('счётчики полос', () => {
  it('хаб не пришёл - нули, кроме идущих', () => {
    expect(bandCounts(undefined, [run('a', morning, 0)], noon)).toEqual({
      scenarios: 0,
      runs: 1,
      queue: 0,
      schedule: 0,
    })
  })
})

describe('мелочи шапки', () => {
  it('место под текст ошибки уходит вместе с двоеточием', () => {
    expect(failureHint('The main thread could not start: ')).toBe('The main thread could not start')
    expect(failureHint('A process went away.')).toBe('A process went away.')
  })

  it('настроение дороги по состоянию прогона', () => {
    expect(roadMood('blocked')).toBe('asking')
    expect(roadMood('paused')).toBe('paused')
    expect(roadMood('running')).toBe('working')
  })

  it('воскресенье - седьмой день', () => {
    expect(isoWeekday(new Date(2026, 9, 18).getTime())).toBe(7)
    expect(isoWeekday(new Date(2026, 9, 19).getTime())).toBe(1)
  })
})
