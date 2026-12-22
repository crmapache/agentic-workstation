import { it, expect, describe } from 'vitest'

import { parseCalendarSettings } from './calendar-parse'
import { TIME_ZONES_MAX, DEFAULT_CALENDAR_SETTINGS } from './calendar-settings'

describe('time zones of the calendar settings', () => {
  it('keeps known zones once and drops the rest', () => {
    const zones = ['Europe/Madrid', 'Mars/Olympus', 'Asia/Tokyo', 'Europe/Madrid', 7]

    expect(parseCalendarSettings({ timeZones: zones }).timeZones).toEqual([
      'Europe/Madrid',
      'Asia/Tokyo',
    ])
  })

  it('leaves the saved zones when another setting changes', () => {
    const base = { ...DEFAULT_CALENDAR_SETTINGS, timeZones: ['Asia/Tokyo'] }

    expect(parseCalendarSettings({ notifyOverlaps: false }, base).timeZones).toEqual(['Asia/Tokyo'])
    expect(parseCalendarSettings({ timeZones: 'Europe/Madrid' }, base).timeZones).toEqual([
      'Asia/Tokyo',
    ])
    expect(parseCalendarSettings({ timeZones: [] }, base).timeZones).toEqual([])
  })

  it('reads settings saved before zones existed and caps the list', () => {
    expect(parseCalendarSettings({ reminders: [5] }).timeZones).toEqual([])

    const many = Intl.supportedValuesOf('timeZone').slice(0, TIME_ZONES_MAX + 5)

    expect(parseCalendarSettings({ timeZones: many }).timeZones).toHaveLength(TIME_ZONES_MAX)
  })
})
