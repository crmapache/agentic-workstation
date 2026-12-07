import { it, expect, describe } from 'vitest'

import { fillTone, overTone, paceTone, levelTone } from './RingMeter.utils'

const HOUR = 60 * 60 * 1000
const WEEK = 7 * 24 * HOUR
const NOW = Date.parse('2026-12-04T12:19:00Z')

describe('шкала ступеней', () => {
  it('окно лимита красится по темпу: 48% недели на второй день - выше нормы', () => {
    // До сброса почти шесть дней: прошла седьмая часть недели, а израсходована половина.
    const resetsAt = NOW + 5 * 24 * HOUR + 22 * HOUR

    expect(paceTone(48, resetsAt, WEEK, NOW)).toBe('high')
    expect(paceTone(52, resetsAt, WEEK, NOW)).toBe('danger')
    // Та же половина в последний день - в запасе.
    expect(paceTone(48, NOW + 6 * HOUR, WEEK, NOW)).toBe('success')
  })

  it('у предела тревога в любом темпе; без длины окна и после сброса - только предел', () => {
    expect(paceTone(97, NOW + HOUR, WEEK, NOW)).toBe('danger')
    expect(paceTone(91, NOW + HOUR, WEEK, NOW)).toBe('high')
    expect(paceTone(60, NOW + WEEK - HOUR, null, NOW)).toBe('success')
    expect(paceTone(60, NOW - 1, WEEK, NOW)).toBe('success')
    expect(paceTone(60, null, WEEK, NOW)).toBe('success')
  })

  it('обгон ровного темпа - ступенями', () => {
    expect(overTone(-5)).toBe('success')
    expect(overTone(10)).toBe('warning')
    expect(overTone(30)).toBe('high')
    expect(overTone(40)).toBe('danger')
  })

  it('заполненность контекста - 50, 70 и 85 процентов', () => {
    expect(fillTone(14)).toBe('success')
    expect(fillTone(55)).toBe('warning')
    expect(fillTone(75)).toBe('high')
    expect(fillTone(93)).toBe('danger')
  })

  it('полоса лимита - уровень сервера, а без него - процент', () => {
    expect(levelTone(20, 'normal')).toBe('success')
    expect(levelTone(20, 'warning')).toBe('warning')
    expect(levelTone(20, 'critical')).toBe('danger')
    expect(levelTone(75, '')).toBe('warning')
    expect(levelTone(95, 'normal')).toBe('danger')
  })
})
