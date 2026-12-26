import { it, expect, describe } from 'vitest'

import { MINUTE_MS, SECOND_MS } from '@shared/time-units'

import { SleepMeter } from './sleep-meter'

describe('SleepMeter', () => {
  it('takes a long gap between marks for sleep, each one once', () => {
    const meter = new SleepMeter(0)

    expect(meter.mark(30 * SECOND_MS)).toBe(0)
    expect(meter.mark(30 * SECOND_MS + 15 * MINUTE_MS)).toBe(15 * MINUTE_MS)
    expect(meter.mark(30 * SECOND_MS + 15 * MINUTE_MS)).toBe(0)
  })

  it('does not take a late timer or a clock set back for sleep', () => {
    const meter = new SleepMeter(0)

    expect(meter.mark(50 * SECOND_MS)).toBe(0)
    expect(meter.mark(10 * SECOND_MS)).toBe(0)
  })
})
