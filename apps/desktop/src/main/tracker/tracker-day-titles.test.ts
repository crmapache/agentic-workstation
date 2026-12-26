import { it, expect, describe } from 'vitest'

import { dayInTitle } from './tracker-day-titles'

const DECEMBER = Date.UTC(2026, 11, 6)

describe('день из названия колонки', () => {
  it.each([
    ['Понедельник, 7 декабря', '2026-12-07'],
    ['Пятница, 1 января', '2027-01-01'],
    ['Mon, Dec 7', '2026-12-07'],
    ['Monday, December 7', '2026-12-07'],
    ['7 Dec', '2026-12-07'],
    ['lunes, 7 de diciembre', '2026-12-07'],
    ['2026-12-07', '2026-12-07'],
    ['7 декабря 2025', '2025-12-07'],
  ])('%s', (title, date) => {
    expect(dayInTitle(title, DECEMBER)).toBe(date)
  })

  it.each([
    'Budget Pacing: Axxon Lab 7 ноября',
    'Понедельник',
    'Разное',
    'Неделя 51',
    'Вторник, 7 декабря',
    '31 февраля',
    '',
  ])('не день: %s', (title) => {
    expect(dayInTitle(title, DECEMBER)).toBeNull()
  })
})
