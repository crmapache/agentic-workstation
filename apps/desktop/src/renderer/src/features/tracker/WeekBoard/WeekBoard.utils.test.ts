import { it, expect, describe } from 'vitest'

import type { TrackerCard, TrackerGroup } from '@shared/tracker'
import { weekDates } from '@shared/tracker-days'

import { dayOf, cardOf, listOf } from '../tracker-fixture'
import type { WeekLayoutArgs } from './WeekBoard.types'
import {
  dayCards,
  layoutWeek,
  weekDaysOf,
  comingWeeks,
  pastWeeksOf,
  leftFromPast,
} from './WeekBoard.utils'

/** Четверг недели с понедельника 21 декабря. */
const TODAY = '2026-12-24'

const done = (id: string) => cardOf(id, { done: true })

const weekOf = (days: Record<string, TrackerCard[]>) =>
  listOf(
    'l',
    Object.entries(days).map(([date, tasks]) => dayOf('l', date, tasks)),
    'week',
  )

describe('какие недели на листе', () => {
  it('ближайшие подряд, дальние - только где что-то есть', () => {
    const list = weekOf({ '2027-05-05': [cardOf('a')] })

    expect(comingWeeks(list, TODAY, 0)).toEqual([
      '2026-12-21',
      '2026-12-28',
      '2027-01-04',
      '2027-01-11',
      '2027-05-03',
    ])
    expect(comingWeeks(list, TODAY, 4)).toHaveLength(9)
  })

  it('прошлые - последняя первой, со счётом по дням; эта неделя - не прошлая', () => {
    const list = weekOf({
      '2026-12-02': [done('a')],
      '2026-12-16': [done('b'), cardOf('c')],
      '2026-12-18': [done('d')],
      '2026-12-21': [done('e')],
    })

    expect(pastWeeksOf(list, TODAY)).toEqual([
      { monday: '2026-12-14', counts: [0, 0, 2, 0, 1, 0, 0], total: 3, left: 1 },
      { monday: '2026-11-30', counts: [0, 0, 1, 0, 0, 0, 0], total: 1, left: 0 },
    ])
  })

  it('несделанное из прошлых недель - без карточек, чей срок держит сценарий', () => {
    const list = weekOf({
      '2026-12-16': [cardOf('a'), done('b'), cardOf('c', { lock: 'run' })],
      '2026-12-21': [cardOf('d')],
    })

    expect(leftFromPast(list, TODAY).map((card) => card.id)).toEqual(['a'])
  })

  it('у недели всегда семь дней, пустые - со своим id', () => {
    const days = weekDaysOf(weekOf({ '2026-12-24': [cardOf('a')] }), '2026-12-21')

    expect(days.map((day) => day.day)).toEqual(weekDates('2026-12-21'))
    expect(days[0]).toMatchObject({ id: 'l_2026-12-21', isDay: true, tasks: [] })
  })
})

describe('карточки дня', () => {
  it('открытые видны все, сделанные - пока всего не больше потолка, порядок прежний', () => {
    const tasks = [
      done('1'),
      cardOf('a'),
      done('2'),
      cardOf('b'),
      done('3'),
      cardOf('c'),
      done('4'),
    ]

    expect(dayCards(tasks, false).map((card) => card.id)).toEqual(['1', 'a', '2', 'b', 'c'])
    expect(dayCards(tasks, true)).toHaveLength(7)
    expect(
      dayCards(
        Array.from({ length: 9 }, (_, i) => cardOf(`${i}`)),
        false,
      ),
    ).toHaveLength(9)
  })
})

describe('раскладка недели во всю ширину', () => {
  const days = (busy: Record<string, TrackerCard[]>): TrackerGroup[] =>
    weekDaysOf(weekOf(busy), '2026-12-21')
  const layout = (args: Partial<WeekLayoutArgs> & Pick<WeekLayoutArgs, 'days'>) =>
    layoutWeek({ today: TODAY, width: 776, scale: 1, folded: {}, ...args })
  const open = (laid: ReturnType<typeof layout>) =>
    laid.days.map((day) => (day.isOpen ? 'O' : '-')).join('')
  const week = days({
    '2026-12-21': [done('a')],
    '2026-12-23': [done('b')],
    '2026-12-24': [cardOf('c')],
  })

  it('тесно: сегодня раскрыто, оставшееся место - завтра, сделанное и пустое - полосками', () => {
    const laid = layout({ days: week })

    expect(open(laid)).toBe('---OO--')
    expect(laid.column).toBeGreaterThanOrEqual(220)
    expect(laid.isCompact).toBe(false)
  })

  it('просторно: раскрыты все семь', () => {
    expect(open(layout({ days: week, width: 1700 }))).toBe('OOOOOOO')
  })

  it('дни с работой раскрыты всегда, пусть и мелкими карточками', () => {
    const laid = layout({
      days: days({
        '2026-12-21': [cardOf('a')],
        '2026-12-22': [cardOf('b')],
        '2026-12-24': [cardOf('c')],
        '2026-12-25': [cardOf('d')],
        '2026-12-26': [cardOf('e')],
      }),
    })

    expect(open(laid)).toBe('OO-OOO-')
    expect(laid.isCompact).toBe(true)
  })

  it('пустая неделя впереди: ни один день места не просит', () => {
    const next = weekDaysOf(weekOf({}), '2027-01-04')

    expect(open(layout({ days: next }))).toBe('-------')
    expect(open(layout({ days: next, width: 1700 }))).toBe('OOOOOOO')
  })

  it('в прошлой неделе сделанное раскрыто: её открыли посмотреть', () => {
    const past = weekDaysOf(weekOf({ '2026-12-16': [done('a')] }), '2026-12-14')

    expect(layout({ days: past }).days[2]?.isOpen).toBe(true)
  })

  it('что человек свернул или развернул сам - как он сказал; крупный текст просит больше места', () => {
    const folded = { 'l_2026-12-24': true, 'l_2026-12-21': false }

    expect(open(layout({ days: week, folded }))[0]).toBe('O')
    expect(open(layout({ days: week, folded }))[3]).toBe('-')
    expect(open(layout({ days: week, scale: 1.6 }))).toBe('---O---')
  })
})
