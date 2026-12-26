import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { nextHourDue } from './scenario-clock'

describe('next due hour on a day the clock changes', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'Europe/Madrid')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('goes to tomorrow, not back to today, in a day of 25 hours', () => {
    const from = new Date(2026, 9, 25, 0, 31).getTime()

    expect(nextHourDue({ at: 30, repeat: 'daily', weekday: 1 }, from)).toBe(
      new Date(2026, 9, 26, 0, 30).getTime(),
    )
  })

  it('keeps nine in the morning through the change', () => {
    const from = new Date(2027, 2, 27, 10).getTime()

    expect(nextHourDue({ at: 9 * 60, repeat: 'daily', weekday: 1 }, from)).toBe(
      new Date(2027, 2, 28, 9).getTime(),
    )
  })
})
