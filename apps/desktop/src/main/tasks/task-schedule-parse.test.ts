import { it, expect, describe } from 'vitest'

import { WINDOWS_MAX } from '@shared/tasks'

import { scheduleOf } from './task-schedule-parse'

describe('scheduleOf', () => {
  it('reads an interval with its step, days and windows', () => {
    expect(
      scheduleOf({
        repeat: 'interval',
        every: 30,
        days: [5, 1],
        windows: [{ from: 9 * 60, to: 18 * 60 }],
      }),
    ).toMatchObject({
      repeat: 'interval',
      every: 30,
      days: [1, 5],
      windows: [{ from: 540, to: 1080 }],
    })
  })

  it('turns a step outside the list into the default one', () => {
    expect(scheduleOf({ repeat: 'interval', every: 7 }).every).toBe(60)
    expect(scheduleOf({ repeat: 'interval', every: '30' }).every).toBe(60)
  })

  it('keeps windows inside the day, as objects, and no more than the cap', () => {
    const many = Array.from({ length: WINDOWS_MAX + 3 }, () => ({ from: 60, to: 120 }))

    expect(scheduleOf({ windows: [{ from: -5, to: 5000 }, 'noon', null] }).windows).toEqual([
      { from: 0, to: 24 * 60 - 1 },
    ])
    expect(scheduleOf({ windows: many }).windows).toHaveLength(WINDOWS_MAX)
    expect(scheduleOf({}).windows).toEqual([])
  })

  it('turns a stored hourly task into the same runs of an interval (ADR 0219)', () => {
    expect(scheduleOf({ repeat: 'hourly', at: 0, days: [1, 2, 3, 4, 5] })).toMatchObject({
      repeat: 'interval',
      every: 60,
      days: [],
      windows: [],
    })
    expect(scheduleOf({ repeat: 'hourly', at: 30 })).toMatchObject({
      repeat: 'interval',
      windows: [{ from: 30, to: 23 * 60 + 30 }],
    })
  })
})
