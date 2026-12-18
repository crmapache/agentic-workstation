import { it, expect, describe } from 'vitest'

import {
  weekOf,
  addDays,
  isoDayOf,
  mondayOf,
  dayNumber,
  isRealDay,
  daysBetween,
} from './days.utils'

describe('дни по часам телефона', () => {
  it('неделя - с понедельника, и через границу месяца и года', () => {
    expect(mondayOf('2026-12-18')).toBe('2026-12-14')
    expect(mondayOf('2026-12-14')).toBe('2026-12-14')
    expect(mondayOf('2026-12-20')).toBe('2026-12-14')
    expect(weekOf('2027-01-01')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ])
  })

  it('дни считаются календарём, а не по 24 часа', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(daysBetween('2026-12-18', '2026-12-19')).toBe(1)
    expect(daysBetween('2026-12-18', '2026-12-11')).toBe(-7)
    expect(dayNumber('2026-12-18')).toBe(18)
    expect(isoDayOf(new Date(2026, 11, 18, 23, 59))).toBe('2026-12-18')
  })

  it('несуществующий день из адреса - не день', () => {
    expect(isRealDay('2026-12-18')).toBe(true)
    expect(isRealDay('2026-02-30')).toBe(false)
    expect(isRealDay('2026-13-01')).toBe(false)
  })
})
