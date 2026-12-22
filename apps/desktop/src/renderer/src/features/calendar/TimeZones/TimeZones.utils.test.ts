import { it, expect, describe } from 'vitest'

import { momentOf, zoneRows, fieldTime, typedMinutes } from './TimeZones.utils'

const LOCAL = 'America/Costa_Rica'
const ZONES = ['Asia/Tokyo', 'Europe/Madrid', 'America/New_York']

/** 22 декабря 2026, 14:05 в Коста-Рике. */
const MOMENT = Date.UTC(2026, 11, 22, 20, 5)

describe('typed time', () => {
  it('reads the ways people write time', () => {
    expect(typedMinutes('9:30', '24h', false)).toBe(570)
    expect(typedMinutes('930', '24h', false)).toBe(570)
    expect(typedMinutes('21.30', '24h', false)).toBe(1290)
    expect(typedMinutes(' 9 pm ', '24h', false)).toBe(1260)
    expect(typedMinutes('9:30p.m.', '12h', false)).toBe(1290)
    expect(typedMinutes('12am', '12h', true)).toBe(0)
  })

  it('keeps the half of the day the field already shows', () => {
    expect(typedMinutes('9:30', '12h', true)).toBe(1290)
    expect(typedMinutes('9:30', '12h', false)).toBe(570)
    expect(typedMinutes('12:15', '12h', false)).toBe(15)
  })

  it('takes a 24-hour time in the 12-hour format as it is', () => {
    expect(typedMinutes('21:30', '12h', false)).toBe(1290)
    expect(typedMinutes('0:15', '12h', true)).toBe(15)
  })

  it('waits for the rest and refuses what is not a time', () => {
    for (const text of ['', '9:', '9:3', '25', '9:75', '13 pm', '0am', 'noon']) {
      expect(typedMinutes(text, '12h', false)).toBeNull()
    }
  })

  it('writes the field in the clock format of the IDE', () => {
    expect(fieldTime(845, '12h')).toBe('2:05')
    expect(fieldTime(5, '12h')).toBe('12:05')
    expect(fieldTime(545, '24h')).toBe('09:05')
  })
})

describe('rows of the zones', () => {
  it('puts this computer first and the rest from west to east', () => {
    const rows = zoneRows([...ZONES, LOCAL], LOCAL, MOMENT)

    expect(rows.map((row) => [row.city, row.shift, row.day, row.minutes])).toEqual([
      ['Costa Rica', 0, '2026-12-22', 845],
      ['New York', 60, '2026-12-22', 905],
      ['Madrid', 420, '2026-12-22', 1265],
      ['Tokyo', 900, '2026-12-23', 305],
    ])
    expect(rows.map((row) => row.isOtherDay)).toEqual([false, false, false, true])
  })

  it('moves every row to the time typed in one of them', () => {
    const tokyo = zoneRows(ZONES, LOCAL, MOMENT).at(-1)
    // 10:00 в Токио 23 декабря - 19:00 накануне в Коста-Рике.
    const moment = tokyo ? momentOf(tokyo, 600) : null
    const [local] = zoneRows(ZONES, LOCAL, moment ?? 0)

    expect(moment).toBe(Date.UTC(2026, 11, 23, 1))
    expect([local?.day, local?.minutes]).toEqual(['2026-12-22', 1140])
  })

  it('counts the difference on the day of the moment, with its daylight time', () => {
    const summer = zoneRows(['Europe/Madrid'], LOCAL, Date.UTC(2026, 6, 1, 12))

    expect(summer[1]?.shift).toBe(480)
  })
})
