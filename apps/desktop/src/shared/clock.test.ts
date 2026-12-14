import { it, expect, describe } from 'vitest'

import { hourText, clockText, minutesClockText } from './clock'

/** Пробелы перед AM/PM у Intl бывают узкими неразрывными - сравниваем обычным. */
const plain = (text: string) => text.replace(/\s/g, ' ')

describe('час для человека', () => {
  const afternoon = new Date(2026, 11, 13, 14, 5).getTime()
  const morning = new Date(2026, 11, 13, 9, 0).getTime()

  it('12-часовой - «2:05 PM», 24-часовой - «14:05»', () => {
    expect(plain(clockText(afternoon, '12h'))).toBe('2:05 PM')
    expect(clockText(afternoon, '24h')).toBe('14:05')
    expect(plain(clockText(morning, '12h'))).toBe('9:00 AM')
    expect(clockText(morning, '24h')).toBe('09:00')
  })

  it('из минут от полуночи: полночь, полдень и край суток', () => {
    expect(plain(minutesClockText(0, '12h'))).toBe('12:00 AM')
    expect(plain(minutesClockText(12 * 60, '12h'))).toBe('12:00 PM')
    expect(minutesClockText(8 * 60 + 30, '24h')).toBe('08:30')
    expect(minutesClockText(24 * 60 + 5, '24h')).toBe('23:59')
  })

  it('час в списке выбора', () => {
    expect(plain(hourText(0, '12h'))).toBe('12 AM')
    expect(plain(hourText(14, '12h'))).toBe('2 PM')
    expect(hourText(14, '24h')).toBe('14')
  })
})
