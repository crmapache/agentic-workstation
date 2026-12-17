import { it, expect, describe } from 'vitest'

import { daysWords } from './week-days.utils'

const NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const name = (day: number) => NAMES[day - 1] ?? ''

describe('days of the week in words', () => {
  it('names the days shortly', () => {
    expect(daysWords([1, 2, 3, 4, 5, 6, 7], name).key).toBe('everyDay')
    expect(daysWords([1, 2, 3, 4, 5], name).key).toBe('weekdays')
    expect(daysWords([6, 7], name).key).toBe('weekend')
    expect(daysWords([1, 2, 3, 4, 6], name)).toEqual({ key: 'list', days: 'Mon-Thu, Sat' })
    expect(daysWords([1, 3, 5], name)).toEqual({ key: 'list', days: 'Mon, Wed, Fri' })
    expect(daysWords([1, 2, 5, 6, 7], name)).toEqual({ key: 'list', days: 'Mon, Tue, Fri-Sun' })
  })
})
