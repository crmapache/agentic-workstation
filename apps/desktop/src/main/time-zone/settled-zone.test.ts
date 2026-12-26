import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { clockText } from '@shared/clock'
import { localFormat } from '@shared/local-format'
import { machineTimeZone } from '@shared/zone-time'

import { settledTimeZone } from './settled-zone'

const MOMENT = Date.UTC(2026, 11, 28, 15)

const moveTo = (zone: string) => {
  vi.stubEnv('TZ', zone)
  vi.advanceTimersByTime(2000)
}

describe('time zone of the computer', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: MOMENT })
    moveTo('America/Costa_Rica')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.useRealTimers()
  })

  it('moves the clock of Date together with the name of the zone', () => {
    expect(settledTimeZone()).toBe('America/Costa_Rica')
    expect(new Date(MOMENT).getHours()).toBe(9)

    moveTo('Europe/Madrid')

    expect(settledTimeZone()).toBe('Europe/Madrid')
    expect(new Date(MOMENT).getHours()).toBe(16)
  })

  it('writes the hour by the new clock, not by the one a formatter was made with', () => {
    const day = localFormat('en-US', { weekday: 'short', hour: '2-digit', hourCycle: 'h23' })

    expect(clockText(MOMENT, '24h')).toBe('09:00')
    expect(day.format(MOMENT)).toBe('Mon, 09')

    moveTo('Asia/Tokyo')

    expect(clockText(MOMENT, '24h')).toBe('00:00')
    expect(day.format(MOMENT)).toBe('Tue, 00')
  })

  it('remembers the zone for a second and then asks again', () => {
    expect(machineTimeZone()).toBe('America/Costa_Rica')
    vi.stubEnv('TZ', 'Europe/Madrid')
    expect(machineTimeZone()).toBe('America/Costa_Rica')
    vi.advanceTimersByTime(1000)
    expect(machineTimeZone()).toBe('Europe/Madrid')
  })
})
