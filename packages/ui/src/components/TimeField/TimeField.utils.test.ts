import { it, expect, describe } from 'vitest'

import { DIAL_HOURS } from './TimeField.constants'
import {
  pad2,
  dayHour,
  clampDay,
  dialHour,
  withHour,
  minutesOf,
  withMinute,
} from './TimeField.utils'

describe('TimeField utils', () => {
  it('lists minutes by step and keeps an off-step value', () => {
    expect(minutesOf(15, 30)).toEqual([0, 15, 30, 45])
    expect(minutesOf(15, 7)).toEqual([0, 7, 15, 30, 45])
  })

  it('changes the hour or the minutes alone', () => {
    expect(withHour(9 * 60 + 30, 14)).toBe(14 * 60 + 30)
    expect(withMinute(9 * 60 + 30, 5)).toBe(9 * 60 + 5)
    expect(pad2(7)).toBe('07')
  })

  it('keeps a value from disk inside the day', () => {
    expect(clampDay(-10)).toBe(0)
    expect(clampDay(24 * 60 + 5)).toBe(23 * 60 + 59)
    expect(withMinute(24 * 60 + 5, 40)).toBe(23 * 60 + 40)
  })

  it('reads the 12-hour dial both ways: 12 AM is midnight, 12 PM is noon', () => {
    expect(DIAL_HOURS).toEqual([12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    expect([0, 1, 11, 12, 13, 23].map(dialHour)).toEqual([12, 1, 11, 12, 1, 11])
    expect(dayHour(12, false)).toBe(0)
    expect(dayHour(12, true)).toBe(12)
    expect(dayHour(2, true)).toBe(14)
    expect(dayHour(11, false)).toBe(11)
  })
})
