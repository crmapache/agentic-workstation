import { it, expect, describe } from 'vitest'

import { fieldsOf, momentOf, defaultMoment } from './RemindScreen.utils'

describe('напоминание себе', () => {
  it('по умолчанию - ровный час через час', () => {
    const now = new Date(2026, 11, 20, 14, 37).getTime()

    expect(fieldsOf(defaultMoment(now))).toEqual({ date: '2026-12-20', time: '15:00' })
  })

  it('поля - момент по часам телефона; кривое и несуществующее - null', () => {
    expect(momentOf('2026-12-21', '09:30')).toBe(new Date(2026, 11, 21, 9, 30).getTime())
    expect(momentOf('2026-02-30', '09:30')).toBeNull()
    expect(momentOf('tomorrow', '09:30')).toBeNull()
    expect(momentOf('2026-12-21', '')).toBeNull()
  })
})
