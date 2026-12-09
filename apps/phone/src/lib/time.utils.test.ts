import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import { clockText, sinceText, momentText, durationText, remainingText } from './time.utils'

/** Подстановка вместо i18next: ключ и значения - видно, какая ветка сработала. */
const t = ((key: string, values: Record<string, unknown> = {}) =>
  `${key}${JSON.stringify(values)}`) as unknown as TFunction

describe('время коротко', () => {
  it('длительность работы - всегда с секундами, как в IDE', () => {
    expect(durationText(t, 40_000)).toBe('time.seconds{"count":40}')
    expect(durationText(t, 160_000)).toBe('time.minutesSeconds{"minutes":2,"seconds":"40"}')
    expect(durationText(t, 33 * 60_000 + 5_000)).toBe(
      'time.minutesSeconds{"minutes":33,"seconds":"05"}',
    )
    expect(durationText(t, 3 * 3_600_000 + 16 * 60_000 + 7_000)).toBe(
      'time.hoursMinutesSeconds{"hours":3,"minutes":"16","seconds":"07"}',
    )
    expect(durationText(t, 26 * 3_600_000)).toBe(
      'time.hoursMinutesSeconds{"hours":26,"minutes":"00","seconds":"00"}',
    )
  })

  it('как давно - грубо, без секунд после минуты', () => {
    expect(sinceText(t, 0, 15 * 60_000 + 30_000, 0)).toBe('time.minutes{"count":15}')
    expect(sinceText(t, 0, 65 * 60_000, 0)).toBe('time.hoursMinutes{"hours":1,"minutes":5}')
    expect(sinceText(t, 0, 26 * 3_600_000, 0)).toBe('time.daysHours{"days":1,"hours":2}')
  })

  it('сколько осталось - до минуты, нули после первой единицы с ведущим нулём', () => {
    const minute = 60_000
    const hour = 60 * minute
    const day = 24 * hour

    expect(remainingText(t, 4 * day + 13 * hour + 32 * minute)).toBe(
      'time.daysHoursMinutes{"days":4,"hours":"13","minutes":"32"}',
    )
    expect(remainingText(t, 4 * day + 5 * minute)).toBe(
      'time.daysHoursMinutes{"days":4,"hours":"00","minutes":"05"}',
    )
    expect(remainingText(t, 13 * hour + 5 * minute)).toBe(
      'time.hoursMinutes{"hours":13,"minutes":"05"}',
    )
    expect(remainingText(t, 42 * minute)).toBe('time.minutes{"count":42}')
  })

  it('сколько осталось - минуты вверх: последняя минута «1m», остаток минуты не теряется', () => {
    expect(remainingText(t, 20_000)).toBe('time.minutes{"count":1}')
    expect(remainingText(t, 0)).toBe('time.minutes{"count":1}')
    expect(remainingText(t, 59 * 60_000 + 1)).toBe('time.hoursMinutes{"hours":1,"minutes":"00"}')
    expect(remainingText(t, 24 * 3_600_000 - 30_000)).toBe(
      'time.daysHoursMinutes{"days":1,"hours":"00","minutes":"00"}',
    )
  })

  it('отрицательное (часы разошлись) - ноль, а не «-3s»', () => {
    expect(durationText(t, -3000)).toBe('time.seconds{"count":0}')
  })

  it('с какого времени - с поправкой на часы IDE', () => {
    // Часы IDE на минуту впереди: на телефоне 10:00, в IDE 10:01, событие - в 10:00 по IDE.
    expect(sinceText(t, 1_000_000, 1_000_000, 60_000)).toBe('time.minutes{"count":1}')
    expect(sinceText(t, 1_000_000, 1_010_000, 0)).toBe('time.justNow{}')
  })

  it('дольше недели - дата, а не сотни дней', () => {
    expect(sinceText(t, 0, 30 * 24 * 3_600_000, 0)).not.toContain('time.')
  })

  it('момент дня: сегодня - только время, другой день - с датой', () => {
    const now = new Date(2026, 10, 11, 18, 0).getTime()
    const today = new Date(2026, 10, 11, 9, 5).getTime()
    const tomorrow = new Date(2026, 10, 12, 9, 5).getTime()

    expect(momentText(today, now)).toBe(clockText(today))
    expect(momentText(tomorrow, now)).toContain(clockText(tomorrow))
    expect(momentText(tomorrow, now)).not.toBe(clockText(tomorrow))
  })
})
