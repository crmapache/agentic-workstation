import { it, expect, describe } from 'vitest'

import { MAJOR_ZONES } from './time-zone-options.constants'
import { findTimeZones, timeZoneOptions } from './time-zone-options.utils'

const found = (query: string) =>
  findTimeZones(timeZoneOptions(), query).map((option) => option.timeZone)

describe('time zone search', () => {
  it('finds a zone by its city, old name, country and another city of the zone', () => {
    expect(found('new y')[0]).toBe('America/New_York')
    expect(found('kyiv')[0]).toBe('Europe/Kiev')
    expect(found('Kolkata')[0]).toBe('Asia/Calcutta')
    expect(found('san francisco')[0]).toBe('America/Los_Angeles')
    expect(found('spain').slice(0, 3)).toEqual(['Europe/Madrid', 'Atlantic/Canary', 'Africa/Ceuta'])
    expect(found('bogota')[0]).toBe('America/Bogota')
    expect(found('São Paulo')[0]).toBe('America/Sao_Paulo')
  })

  it('finds a zone by the short name of its clock', () => {
    expect(found('est')[0]).toBe('America/New_York')
    expect(found('pdt')[0]).toBe('America/Los_Angeles')
    expect(found('utc')[0]).toBe('UTC')
  })

  it('offers big cities until something is typed and nothing for nonsense', () => {
    expect(found(' ')).toHaveLength(Object.keys(MAJOR_ZONES).length)
    expect(found('zzzz')).toEqual([])
  })

  it('knows every zone it calls a big city', () => {
    const known = new Set(timeZoneOptions().map((option) => option.timeZone))

    expect(Object.keys(MAJOR_ZONES).filter((zone) => !known.has(zone))).toEqual([])
  })
})
