import { it, expect, describe } from 'vitest'

import {
  gmtLabel,
  zoneCity,
  zoneNote,
  clockShort,
  signedHours,
  sortedZones,
} from './time-zones.utils'

const WINTER = Date.UTC(2026, 11, 22, 12)
const SUMMER = Date.UTC(2026, 6, 1, 12)

describe('time zones in words', () => {
  it('names a zone by its city, with the current name of a renamed one', () => {
    expect(zoneCity('America/Costa_Rica')).toBe('Costa Rica')
    expect(zoneCity('America/Argentina/Salta')).toBe('Salta')
    expect(zoneCity('Asia/Calcutta')).toBe('Kolkata')
    expect(zoneCity('UTC')).toBe('UTC')
  })

  it('writes the difference with a sign and minutes only when there are any', () => {
    expect(signedHours(420)).toBe('+7')
    expect(signedHours(-210)).toBe('-3:30')
  })

  it('takes the offset of the moment, not of the zone in general', () => {
    expect(gmtLabel(WINTER, 'Europe/Madrid')).toBe('GMT+1')
    expect(gmtLabel(SUMMER, 'Europe/Madrid')).toBe('GMT+2')
    expect(gmtLabel(WINTER, 'Asia/Calcutta')).toBe('GMT+5:30')
    expect(gmtLabel(WINTER, 'Europe/London')).toBe('GMT')
  })

  it('calls the clock by the short name people say, by season', () => {
    expect(clockShort(WINTER, 'America/Chicago')).toBe('CST')
    expect(clockShort(SUMMER, 'America/Chicago')).toBe('CDT')
    expect(clockShort(SUMMER, 'Europe/London')).toBe('BST')
    expect(clockShort(WINTER, 'Asia/Almaty')).toBe('')
    expect(zoneNote(WINTER, 'America/Chicago')).toBe('Central Time (CST) · GMT-6')
    expect(zoneNote(WINTER, 'America/Costa_Rica')).toBe('Central Standard Time (CST) · GMT-6')
  })

  it('goes from west to east', () => {
    expect(
      sortedZones(['Asia/Tokyo', 'Europe/Madrid', 'America/New_York', 'Europe/Berlin'], WINTER),
    ).toEqual(['America/New_York', 'Europe/Berlin', 'Europe/Madrid', 'Asia/Tokyo'])
  })
})
