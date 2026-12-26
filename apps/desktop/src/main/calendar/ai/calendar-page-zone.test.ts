import { it, expect, describe } from 'vitest'

import { pageZone } from './calendar-page-zone'

const WINTER = Date.UTC(2026, 11, 28)
const HOME = 'America/Costa_Rica'
const AWAY = { fixed: null, known: HOME, machine: 'Europe/Madrid' }

describe('zone of a calendar page', () => {
  it('trusts the person first, then the name on the page', () => {
    expect(pageZone('Asia/Tokyo', { ...AWAY, fixed: 'America/Bogota' }, WINTER)).toBe(
      'America/Bogota',
    )
    expect(pageZone('Asia/Tokyo', AWAY, WINTER)).toBe('Asia/Tokyo')
    expect(pageZone('Central America Standard Time', AWAY, WINTER)).toBe('America/Guatemala')
  })

  it('finds a known zone behind an offset, and keeps the bare offset when there is none', () => {
    expect(pageZone('GMT-06', AWAY, WINTER)).toBe(HOME)
    expect(pageZone('(UTC-06:00) Central America', AWAY, WINTER)).toBe(HOME)
    expect(pageZone('GMT+1', AWAY, WINTER)).toBe('Europe/Madrid')
    expect(pageZone('UTC+05:30', AWAY, WINTER)).toBe('+05:30')
    expect(pageZone('-03:30', AWAY, WINTER)).toBe('-03:30')
    expect(pageZone('GMT', AWAY, WINTER)).toBe('UTC')
  })

  it('stays in the zone of the last reading when the page says nothing', () => {
    expect(pageZone(null, AWAY, WINTER)).toBe(HOME)
    expect(pageZone(' ', AWAY, WINTER)).toBe(HOME)
    expect(pageZone(null, { ...AWAY, known: null }, WINTER)).toBe('Europe/Madrid')
  })

  it('does not guess behind a name it does not know', () => {
    expect(pageZone('My office time', AWAY, WINTER)).toBeNull()
  })
})
