import { it, expect, describe } from 'vitest'

import type { TaskSchedule } from '@shared/tasks'

import { isoDay } from '../../lib/dates.utils'
import { formOf, nextWindow, scheduleOf, scheduleWords } from './tasks.utils'

const schedule = (patch: Partial<TaskSchedule>): TaskSchedule => ({
  repeat: 'daily',
  at: 9 * 60,
  days: [],
  monthDay: 1,
  date: '',
  every: 60,
  windows: [],
  ...patch,
})

const names = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const words = (patch: Partial<TaskSchedule>) =>
  scheduleWords(schedule(patch), {
    weekday: (day) => names[day] ?? '',
    date: () => 'Tue, Dec 1',
    step: (minutes) => `${minutes}m`,
    format: '24h',
  })

describe('scheduleWords', () => {
  it('names each rhythm', () => {
    expect(words({ repeat: 'manual' }).key).toBe('manual')
    expect(words({ repeat: 'monthly', monthDay: 1 })).toMatchObject({
      key: 'monthly',
      values: { time: '09:00', day: '1' },
    })
    expect(words({ repeat: 'monthly', monthDay: 31 }).key).toBe('monthlyLast')
    expect(words({ repeat: 'once', date: '2026-12-01' }).values).toMatchObject({
      date: 'Tue, Dec 1',
      time: '09:00',
    })
  })

  it('calls weekdays, weekends and all days by their names', () => {
    expect(words({ repeat: 'weekly', days: [1, 2, 3, 4, 5] }).key).toBe('weekdays')
    expect(words({ repeat: 'weekly', days: [6, 7] }).key).toBe('weekend')
    expect(words({ repeat: 'weekly', days: [] }).key).toBe('everyDay')
    expect(words({ repeat: 'weekly', days: [1, 3] })).toMatchObject({
      key: 'weekly',
      values: { time: '09:00', days: 'Mon, Wed' },
    })
  })

  it('names an interval by its step, windows and days', () => {
    expect(words({ repeat: 'interval', every: 30 })).toMatchObject({
      key: 'interval',
      values: { step: '30m' },
      on: null,
    })
    expect(
      words({
        repeat: 'interval',
        every: 30,
        days: [1, 2, 3, 4, 5],
        windows: [
          { from: 9 * 60, to: 18 * 60 },
          { from: 20 * 60, to: 20 * 60 },
        ],
      }),
    ).toMatchObject({
      key: 'intervalHours',
      values: { step: '30m', hours: '09:00-18:00, 20:00' },
      on: { key: 'weekdays' },
    })
  })

  it('says a former hourly task the old way', () => {
    expect(
      words({ repeat: 'interval', every: 60, windows: [{ from: 30, to: 23 * 60 + 30 }] }),
    ).toMatchObject({ key: 'intervalAt', values: { minute: '30' } })
    expect(
      words({ repeat: 'interval', every: 30, windows: [{ from: 30, to: 23 * 60 + 30 }] }).key,
    ).toBe('intervalHours')
  })
})

describe('nextWindow', () => {
  it('adds a working day first, then a later window that stays inside the day', () => {
    expect(nextWindow([])).toEqual({ from: 9 * 60, to: 18 * 60 })
    expect(nextWindow([{ from: 9 * 60, to: 18 * 60 }])).toEqual({ from: 19 * 60, to: 21 * 60 })
    expect(nextWindow([{ from: 20 * 60, to: 23 * 60 }])).toEqual({
      from: 24 * 60 - 1 - 120,
      to: 24 * 60 - 1,
    })
  })
})

describe('form day', () => {
  it('keeps the one-off day through the form', () => {
    const now = new Date(2026, 10, 16, 12).getTime()
    const form = formOf(schedule({ repeat: 'once', date: '2026-12-01' }), now)

    expect(isoDay(form.day)).toBe('2026-12-01')
    expect(scheduleOf(form).date).toBe('2026-12-01')
    expect(isoDay(formOf(schedule({}), now).day)).toBe('2026-11-17')
  })
})
