import { it, expect, describe } from 'vitest'

import type { ScenarioSchedule, ScenarioQueueState } from '@shared/claude-scenarios'

import { nextDue, countdown, clockLabel, defaultHour, timetableOf } from './scenarios-hours.utils'
import { queueBehind, queueStanding } from './scenarios-queue.utils'

const hour = (id: string, nextAt: number, missedAt = 0): ScenarioSchedule => ({
  id,
  scenarioId: 's',
  scope: 'project',
  at: 9 * 60,
  repeat: nextAt ? 'daily' : 'once',
  weekday: 1,
  inputs: {},
  nextAt,
  lastAt: 0,
  missedAt,
})

describe('hours', () => {
  it('offers an hour from now, rounded up to five minutes', () => {
    expect(defaultHour(new Date(2026, 0, 1, 10, 2).getTime())).toBe(11 * 60 + 5)
    expect(clockLabel(9 * 60 + 5)).toBe('09:05')
  })

  it('finds the next weekly day', () => {
    const from = new Date(2026, 9, 19, 12, 0).getTime()

    expect(new Date(nextDue({ at: 8 * 60, repeat: 'weekly', weekday: 5 }, from)).getDay()).toBe(5)
    expect(countdown(90 * 60_000)).toBe('1h')
  })

  it('groups the timetable by day and keeps a missed one-off on top', () => {
    const now = new Date(2026, 9, 19, 8, 0).getTime()
    const table = timetableOf(
      [hour('a', now + 3_600_000), hour('b', now + 26 * 3_600_000), hour('c', 0, now - 1000)],
      [],
      now,
    )

    expect(table.missed.map((row) => row.schedule.id)).toEqual(['c'])
    expect(table.days.map((day) => day.awayInDays)).toEqual([0, 1])
    expect(table.count).toBe(3)
  })
})

describe('queue on screen', () => {
  const queue: ScenarioQueueState = {
    waiting: [],
    runId: '',
    runName: '',
    raisedAt: 0,
    held: false,
    heldWhy: '',
    heldName: '',
  }
  const live = [
    { id: 'old', scenarioId: 's', startedAt: 1, inputs: {} },
    { id: 'new', scenarioId: 's', startedAt: 2, inputs: {} },
  ] as never

  it('stands behind the newest run going', () => {
    expect(queueBehind(queue, live)?.id).toBe('new')
  })

  it('says it stopped, on what, and whom it would follow', () => {
    const standing = queueStanding(
      { ...queue, held: true, heldWhy: 'failed', heldName: 'S', runId: 'gone' },
      live,
      [],
    )

    expect(standing.kind).toBe('held')
    expect(standing.kind === 'held' && standing.after?.id).toBe('new')
  })
})
