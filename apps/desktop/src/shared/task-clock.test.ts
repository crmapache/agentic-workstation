import { it, vi, expect, describe, afterEach } from 'vitest'

import { nextDue, GRACE_MS, parseDay, inNewZone, dueVerdict, intervalMinutes } from './task-clock'
import type { Task, TaskSchedule } from './tasks'
import { MINUTE_MS } from './time-units'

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

/** Местное время: тесты не зависят от пояса машины. */
const local = (year: number, month: number, day: number, hours = 0, minutes = 0) =>
  new Date(year, month - 1, day, hours, minutes).getTime()

describe('nextDue', () => {
  it('has no due time for a manual task', () => {
    expect(nextDue(schedule({ repeat: 'manual' }), local(2026, 11, 16, 8))).toBe(0)
  })

  it('runs a daily task today before its hour and tomorrow after it', () => {
    const daily = schedule({ repeat: 'daily' })

    expect(nextDue(daily, local(2026, 11, 16, 8))).toBe(local(2026, 11, 16, 9))
    expect(nextDue(daily, local(2026, 11, 16, 9))).toBe(local(2026, 11, 17, 9))
  })

  it('runs an interval task all day on a steady grid when it has no windows', () => {
    const half = schedule({ repeat: 'interval', every: 30 })

    expect(nextDue(half, local(2026, 11, 16, 8, 10))).toBe(local(2026, 11, 16, 8, 30))
    expect(nextDue(half, local(2026, 11, 16, 8, 30))).toBe(local(2026, 11, 16, 9))
    expect(nextDue(half, local(2026, 11, 16, 23, 40))).toBe(local(2026, 11, 17, 0))
    expect(intervalMinutes(half)).toHaveLength(48)
  })

  it('runs an interval task inside its windows, the end included', () => {
    // 16.11.2026 - понедельник; будни с 9 до 18 и вечер с 20 до 22, каждые полчаса.
    const work = schedule({
      repeat: 'interval',
      every: 30,
      days: [1, 2, 3, 4, 5],
      windows: [
        { from: 9 * 60, to: 18 * 60 },
        { from: 20 * 60, to: 22 * 60 },
      ],
    })

    expect(nextDue(work, local(2026, 11, 16, 7))).toBe(local(2026, 11, 16, 9))
    expect(nextDue(work, local(2026, 11, 16, 17, 45))).toBe(local(2026, 11, 16, 18))
    expect(nextDue(work, local(2026, 11, 16, 18))).toBe(local(2026, 11, 16, 20))
    expect(nextDue(work, local(2026, 11, 16, 22))).toBe(local(2026, 11, 17, 9))
    // Пятница вечером - следующий будний день, понедельник.
    expect(nextDue(work, local(2026, 11, 20, 22, 10))).toBe(local(2026, 11, 23, 9))
    expect(intervalMinutes(work)).toHaveLength(19 + 5)
  })

  it('starts the steps of a window at its start, not on the hour', () => {
    const hourly = schedule({ repeat: 'interval', windows: [{ from: 15, to: 23 * 60 + 15 }] })

    expect(nextDue(hourly, local(2026, 11, 16, 8, 10))).toBe(local(2026, 11, 16, 8, 15))
    expect(nextDue(hourly, local(2026, 11, 16, 8, 15))).toBe(local(2026, 11, 16, 9, 15))
    expect(nextDue(hourly, local(2026, 11, 16, 23, 40))).toBe(local(2026, 11, 17, 0, 15))
  })

  it('runs a window past midnight on the day it started', () => {
    // Только понедельник, с 22:00 до 02:00, каждый час.
    const night = schedule({
      repeat: 'interval',
      days: [1],
      windows: [{ from: 22 * 60, to: 2 * 60 }],
    })

    expect(nextDue(night, local(2026, 11, 16, 12))).toBe(local(2026, 11, 16, 22))
    expect(nextDue(night, local(2026, 11, 16, 23, 30))).toBe(local(2026, 11, 17, 0))
    expect(nextDue(night, local(2026, 11, 17, 1, 10))).toBe(local(2026, 11, 17, 2))
    expect(nextDue(night, local(2026, 11, 17, 2))).toBe(local(2026, 11, 23, 22))
  })

  it('merges overlapping windows and runs a one-minute window once', () => {
    const twice = schedule({
      repeat: 'interval',
      every: 60,
      windows: [
        { from: 9 * 60, to: 11 * 60 },
        { from: 10 * 60, to: 12 * 60 },
        { from: 15 * 60 + 5, to: 15 * 60 + 5 },
      ],
    })

    expect(intervalMinutes(twice)).toEqual([540, 600, 660, 720, 905])
    expect(nextDue(twice, local(2026, 11, 16, 12))).toBe(local(2026, 11, 16, 15, 5))
  })

  it('keeps the wall clock of a window across a daylight saving change', () => {
    const morning = schedule({
      repeat: 'interval',
      every: 60,
      windows: [{ from: 9 * 60, to: 10 * 60 }],
    })
    // 29.03.2026 в Европе и 08.03.2026 в США - переход на летнее время; срок всё равно в девять.
    const before = local(2026, 3, 7, 12)

    expect(new Date(nextDue(morning, before)).getHours()).toBe(9)
    expect(new Date(nextDue(morning, local(2026, 3, 28, 12))).getHours()).toBe(9)
  })

  it('runs a weekly task only on its days', () => {
    // 16.11.2026 - понедельник.
    const weekly = schedule({ repeat: 'weekly', days: [3, 5] })

    expect(nextDue(weekly, local(2026, 11, 16, 10))).toBe(local(2026, 11, 18, 9))
    expect(nextDue(weekly, local(2026, 11, 18, 9))).toBe(local(2026, 11, 20, 9))
    expect(nextDue(weekly, local(2026, 11, 20, 12))).toBe(local(2026, 11, 25, 9))
  })

  it('takes a weekly task without days as every day', () => {
    expect(nextDue(schedule({ repeat: 'weekly' }), local(2026, 11, 16, 10))).toBe(
      local(2026, 11, 17, 9),
    )
  })

  it('runs a monthly task on its day, this month or the next', () => {
    const first = schedule({ repeat: 'monthly', monthDay: 1 })

    expect(nextDue(first, local(2026, 11, 16, 10))).toBe(local(2026, 12, 1, 9))
    expect(nextDue(first, local(2026, 12, 1, 8))).toBe(local(2026, 12, 1, 9))
    expect(nextDue(first, local(2026, 12, 31, 23))).toBe(local(2027, 1, 1, 9))
  })

  it('moves a day the month lacks to its last day', () => {
    const last = schedule({ repeat: 'monthly', monthDay: 31 })

    expect(nextDue(last, local(2027, 2, 1, 10))).toBe(local(2027, 2, 28, 9))
    expect(nextDue(last, local(2027, 2, 28, 10))).toBe(local(2027, 3, 31, 9))
  })

  it('runs a one-off task once and never again', () => {
    const once = schedule({ repeat: 'once', date: '2026-11-20', at: 14 * 60 + 30 })

    expect(nextDue(once, local(2026, 11, 16))).toBe(local(2026, 11, 20, 14, 30))
    expect(nextDue(once, local(2026, 11, 20, 14, 30))).toBe(0)
    expect(nextDue(schedule({ repeat: 'once', date: 'soon' }), local(2026, 11, 16))).toBe(0)
  })
})

describe('parseDay', () => {
  it('reads a real calendar day only', () => {
    expect(parseDay('2026-02-28')?.getDate()).toBe(28)
    expect(parseDay('2026-02-30')).toBeNull()
    expect(parseDay('26-2-3')).toBeNull()
  })
})

describe('dueVerdict', () => {
  const now = local(2026, 12, 1, 9, 2)

  it('runs a due task within the grace window', () => {
    expect(dueVerdict({ enabled: true, nextAt: local(2026, 12, 1, 9), catchUp: false }, now)).toBe(
      'run',
    )
  })

  it('catches up a long missed task once if it asks for it', () => {
    const missed = { enabled: true, nextAt: now - GRACE_MS - MINUTE_MS }

    expect(dueVerdict({ ...missed, catchUp: true }, now)).toBe('catchUp')
    expect(dueVerdict({ ...missed, catchUp: false }, now)).toBe('missed')
  })

  it('waits for a future, disabled or unscheduled task', () => {
    expect(dueVerdict({ enabled: true, nextAt: now + MINUTE_MS, catchUp: true }, now)).toBe('wait')
    expect(dueVerdict({ enabled: false, nextAt: now - MINUTE_MS, catchUp: true }, now)).toBe('wait')
    expect(dueVerdict({ enabled: true, nextAt: 0, catchUp: true }, now)).toBe('wait')
  })
})

describe('a computer in another time zone', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  /** Полдень 28 декабря 2026 в Коста-Рике, в Мадриде - семь вечера. */
  const NOW = Date.UTC(2026, 11, 28, 18)
  const moved = (rhythm: Partial<TaskSchedule>, patch: Partial<Task> = {}): Task => {
    vi.stubEnv('TZ', 'America/Costa_Rica')

    const set = schedule(rhythm)
    const nextAt = nextDue(set, NOW)
    const task = { kind: 'schedule', enabled: true, skipAt: 0, schedule: set, nextAt, ...patch }

    vi.stubEnv('TZ', 'Europe/Madrid')

    return inNewZone(task as Task, NOW)
  }

  it('runs a rhythm by the clock of the new place', () => {
    expect(moved({ repeat: 'daily' }).nextAt).toBe(Date.UTC(2026, 11, 29, 8))
  })

  it('keeps the moment of a one-time run and rewrites its day and hour', () => {
    const task = moved({ repeat: 'once', date: '2026-12-28', at: 21 * 60 })

    expect(task.nextAt).toBe(Date.UTC(2026, 11, 29, 3))
    expect(task.schedule).toMatchObject({ date: '2026-12-29', at: 4 * 60 })
  })

  it('carries the skipped run along, and leaves a due that has come', () => {
    const skipped = Date.UTC(2026, 11, 29, 15)

    expect(moved({ repeat: 'daily' }, { nextAt: skipped, skipAt: skipped }).skipAt).toBe(
      Date.UTC(2026, 11, 29, 8),
    )
    expect(moved({ repeat: 'daily' }, { nextAt: NOW - 1 }).nextAt).toBe(NOW - 1)
    expect(moved({ repeat: 'daily' }, { enabled: false, nextAt: 0 }).nextAt).toBe(0)
  })
})
