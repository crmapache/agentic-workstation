import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { DEFAULT_CALENDAR_SETTINGS } from './calendar-settings'
import { HOUR_MS } from './time-units'
import {
  isDayOff,
  workDayAt,
  isWorkTime,
  minuteInDay,
  workSpansIn,
  workStartMinute,
} from './work-time'

/** Компьютер в Мадриде, работа - с девяти до шести по будням. */
const LOCAL = { ...DEFAULT_CALENDAR_SETTINGS }
const HOME = { ...LOCAL, workZone: 'America/Costa_Rica' }

const local = (day: number, hour = 0, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()

/** Рабочие отрезки местного дня часами от его полуночи. */
const hoursOn = (settings: typeof LOCAL, day: number) =>
  workSpansIn(settings, local(day), local(day + 1)).map((span) =>
    [span.from, span.to].map((ms) => (ms - local(day)) / HOUR_MS),
  )

describe('working time', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 28) })
    vi.stubEnv('TZ', 'Europe/Madrid')
    vi.advanceTimersByTime(2000)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.useRealTimers()
  })

  it('goes with the computer until a zone is picked', () => {
    // 28 декабря 2026 - понедельник, 27-е - воскресенье.
    expect(hoursOn(LOCAL, 28)).toEqual([[9, 18]])
    expect(hoursOn(LOCAL, 27)).toEqual([])
    expect(isWorkTime(LOCAL, local(28, 9))).toBe(true)
    expect(isWorkTime(LOCAL, local(28, 18))).toBe(false)
    expect(workStartMinute(LOCAL, local(28, 12))).toBe(9 * 60)
  })

  it('stays at home when the zone is picked, over the local midnight too', () => {
    // 9:00-18:00 в Коста-Рике - это 16:00-01:00 в Мадриде.
    expect(hoursOn(HOME, 28)).toEqual([[16, 24]])
    expect(hoursOn(HOME, 29)).toEqual([
      [0, 1],
      [16, 24],
    ])
    // Суббота в Мадриде начинается с последнего часа пятницы дома.
    expect(hoursOn(HOME, 26)).toEqual([[0, 1]])
    expect(isDayOff(HOME, local(26), local(27))).toBe(true)
    expect(isDayOff(HOME, local(28), local(29))).toBe(false)
    expect(isWorkTime(HOME, local(28, 10))).toBe(false)
    expect(isWorkTime(HOME, local(29, 0, 30))).toBe(true)
    expect(workStartMinute(HOME, local(28, 20))).toBe(16 * 60)
  })

  it('keeps one working day through the local midnight: the morning sync runs once', () => {
    expect(workDayAt(HOME, local(28, 23, 30))).toBe('2026-12-28')
    expect(workDayAt(HOME, local(29, 0, 30))).toBe('2026-12-28')
    expect(workDayAt(LOCAL, local(29, 0, 30))).toBe('2026-12-29')
  })

  it('takes a day that ends at midnight', () => {
    const late = { ...LOCAL, workHours: { from: 12 * 60, to: 24 * 60 } }

    expect(hoursOn(late, 28)).toEqual([[12, 24]])
  })
})

describe('minute of a local day', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'Europe/Madrid')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('goes by the clock on the days it changes', () => {
    const spring = [new Date(2027, 2, 28).getTime(), new Date(2027, 2, 29).getTime()] as const
    const autumn = [new Date(2026, 9, 25).getTime(), new Date(2026, 9, 26).getTime()] as const

    expect(spring[1] - spring[0]).toBe(23 * HOUR_MS)
    expect(minuteInDay(new Date(2027, 2, 28, 10).getTime(), ...spring)).toBe(600)
    expect(autumn[1] - autumn[0]).toBe(25 * HOUR_MS)
    expect(minuteInDay(new Date(2026, 9, 25, 10).getTime(), ...autumn)).toBe(600)
  })

  it('keeps what lies outside the day at its edges', () => {
    const day = [local(28), local(29)] as const

    expect(minuteInDay(local(27, 23), ...day)).toBe(0)
    expect(minuteInDay(local(29, 1), ...day)).toBe(1440)
  })
})
