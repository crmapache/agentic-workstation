import { it, expect, describe } from 'vitest'

import {
  dayTitle,
  mondayOf,
  shiftDate,
  weekDates,
  weekTitle,
  dayGroupId,
  dayGroupOf,
  weeksBetween,
} from './tracker-days'

describe('дни недельного листа', () => {
  it('id дня разбирается обратно; колонка и лист - не день', () => {
    const list = '983639f5-ea3f-4983-8060-5671c09390f8'

    expect(dayGroupOf(dayGroupId(list, '2026-12-24'))).toEqual({ listId: list, date: '2026-12-24' })
    expect(dayGroupOf(dayGroupId(list, null))).toEqual({ listId: list, date: null })
    expect(dayGroupOf(list)).toBeNull()
    expect(dayGroupOf(`${list}_2026-02-31`)).toBeNull()
  })

  it('неделя - с понедельника, через границу месяца и года', () => {
    expect(mondayOf('2026-12-24')).toBe('2026-12-21')
    expect(mondayOf('2026-12-27')).toBe('2026-12-21')
    expect(weekDates('2026-12-28').at(-1)).toBe('2027-01-03')
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01')
    expect(weeksBetween('2026-12-07', '2026-12-28')).toBe(3)
  })

  it('подписи', () => {
    expect(weekTitle('2026-12-21')).toBe('Dec 21 - 27')
    expect(weekTitle('2026-12-28')).toBe('Dec 28 - Jan 3')
    expect(dayTitle('2026-12-24')).toBe('Thu, Dec 24')
    expect(dayTitle(null)).toBe('No date')
  })
})
