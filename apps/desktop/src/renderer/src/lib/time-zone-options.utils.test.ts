import { it, expect, describe } from 'vitest'

import { MAJOR_ZONES, NAMED_ZONES } from './time-zone-options.constants'
import { zoneChoice, findTimeZones, timeZoneOptions } from './time-zone-options.utils'

const found = (query: string) =>
  findTimeZones(timeZoneOptions(), query).map((option) => option.timeZone)

const rows = (query: string) =>
  findTimeZones(timeZoneOptions(), query).map((option) => [option.label, option.note])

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

  it('finds a zone by the short name of its clock, the zone itself before its cities', () => {
    expect(rows('est')[0]).toEqual(['Eastern Time', 'EST / EDT · New York'])
    expect(found('pdt')[0]).toBe('America/Los_Angeles')
    expect(found('ct')[0]).toBe('America/Chicago')
    expect(found('utc')[0]).toBe('UTC')
    expect(found('cet')[0]).toBe('Europe/Berlin')
    expect(found('msk')[0]).toBe('Europe/Moscow')
    expect(rows('aest')[0]).toEqual(['Australian Eastern Time', 'AEST / AEDT · Sydney'])
  })

  it('shows every zone people call by the same letters, the most common first', () => {
    expect(found('CST').slice(0, 3)).toEqual(['America/Chicago', 'Asia/Shanghai', 'America/Havana'])
    expect(found('ist').slice(0, 3)).toEqual(['Asia/Calcutta', 'Europe/Dublin', 'Asia/Jerusalem'])
    expect(found('bst').slice(0, 2)).toEqual(['Europe/London', 'Asia/Dhaka'])
    expect(found('cst')).toContain('America/Costa_Rica')
  })

  it('finds a zone by its offset', () => {
    expect(found('gmt+5:30')[0]).toBe('Asia/Calcutta')
    expect(found('utc+9')[0]).toBe('Asia/Tokyo')
  })

  it('gives a zone one row: its city does not repeat it', () => {
    for (const query of ['', 'cst', 'central', 'gmt']) {
      expect(new Set(found(query)).size).toBe(found(query).length)
    }
  })

  it('explains a row with the short name and the offset of now', () => {
    const [option] = findTimeZones(timeZoneOptions(), 'costa rica')

    expect(option && zoneChoice(option, Date.UTC(2026, 11, 26)).description).toBe(
      'Costa Rica · CST · GMT-6',
    )
  })

  it('offers big cities until something is typed and nothing for nonsense', () => {
    expect(found(' ')).toHaveLength(Object.keys(MAJOR_ZONES).length)
    expect(found('zzzz')).toEqual([])
  })

  it('knows every zone it calls a big city', () => {
    const known = new Set(timeZoneOptions().map((option) => option.timeZone))

    const listed = [...Object.keys(MAJOR_ZONES), ...NAMED_ZONES]

    expect(listed.filter((zone) => !known.has(zone))).toEqual([])
  })
})
