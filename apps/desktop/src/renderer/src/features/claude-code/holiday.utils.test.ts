import { it, expect, describe } from 'vitest'

import { holidayUnder, msUntilNextDay, isHolidaySeason } from './holiday.utils'

describe('праздничный слой', () => {
  it('окно - с 24 декабря по 3 января включительно', () => {
    expect(isHolidaySeason(new Date(2026, 11, 23))).toBe(false)
    expect(isHolidaySeason(new Date(2026, 11, 24))).toBe(true)
    expect(isHolidaySeason(new Date(2026, 11, 31))).toBe(true)
    expect(isHolidaySeason(new Date(2027, 0, 3))).toBe(true)
    expect(isHolidaySeason(new Date(2027, 0, 4))).toBe(false)
    expect(isHolidaySeason(new Date(2026, 7, 15))).toBe(false)
  })

  it('переключатель сильнее календаря, auto - календарь', () => {
    const august = new Date(2026, 7, 15)

    expect(holidayUnder('on', august)).toBe(true)
    expect(holidayUnder('off', new Date(2026, 11, 25))).toBe(false)
    expect(holidayUnder('auto', august)).toBe(false)
  })

  it('до смены суток - с секундой запаса', () => {
    expect(msUntilNextDay(new Date(2026, 11, 23, 23, 59, 0))).toBe(61_000)
  })
})
