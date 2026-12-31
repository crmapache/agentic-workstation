import { it, expect, describe } from 'vitest'

import type { TrackerRepeat } from '@shared/tracker'
import { dayGroupId } from '@shared/tracker-days'

import { cardOf, listOf, columnOf } from './tracker-fixture'
import {
  dueTone,
  dueDayOf,
  dueInDay,
  dueLabel,
  findNode,
  keptFolds,
  keptSpread,
  repeatWords,
  revealedGroup,
} from './tracker.utils'

const LIST = listOf('l', [columnOf('g', [cardOf('a'), cardOf('a1')])])

const WORDS = { today: 'Today', tomorrow: 'Tomorrow', yesterday: 'Yesterday' }

/** Пятница, 20 ноября 2026, местная полночь - «сегодня» доски. */
const TODAY = new Date(2026, 10, 20).getTime()

describe('узел доски по id', () => {
  it('находит каждый уровень с его родителями', () => {
    expect(findNode([LIST], 'l')?.kind).toBe('list')
    expect(findNode([LIST], 'g')).toMatchObject({ kind: 'group', list: { id: 'l' } })
    expect(findNode([LIST], 'a')).toMatchObject({ kind: 'card', card: { id: 'a' } })
    expect(findNode([LIST], 'a1')).toMatchObject({
      kind: 'card',
      card: { id: 'a1' },
      group: { id: 'g' },
    })
  })

  it('чужой id - null', () => {
    expect(findNode([LIST], 'nope')).toBeNull()
  })
})

describe('где на листе то, что просят показать', () => {
  it('карточка - в своей группе, группа - сама, пустой день - по своему id', () => {
    const empty = dayGroupId('l', '2026-12-30')

    expect(revealedGroup(LIST, 'a')).toBe('g')
    expect(revealedGroup(LIST, 'g')).toBe('g')
    expect(revealedGroup(LIST, empty)).toBe(empty)
  })

  it('лист целиком, чужой день и чужая карточка - нечего обводить', () => {
    expect(revealedGroup(LIST, 'l')).toBeNull()
    expect(revealedGroup(LIST, dayGroupId('other', '2026-12-30'))).toBeNull()
    expect(revealedGroup(LIST, 'nope')).toBeNull()
  })
})

describe('срок карточки', () => {
  it('ближние дни словами, неделя - днём, дальше - датой, время - через пробел', () => {
    expect(dueLabel({ date: '2026-11-20', time: '09:30' }, TODAY, WORDS)).toBe('Today 09:30')
    expect(dueLabel({ date: '2026-11-21', time: null }, TODAY, WORDS)).toBe('Tomorrow')
    expect(dueLabel({ date: '2026-11-19', time: null }, TODAY, WORDS)).toBe('Yesterday')
    expect(dueLabel({ date: '2026-11-24', time: null }, TODAY, WORDS)).toBe('Tue')
    expect(dueLabel({ date: '2026-12-01', time: '18:00' }, TODAY, WORDS)).toBe('Tue, Dec 1 18:00')
  })

  it('срок не датой - как записан, без 1970-го и без тона', () => {
    const due = { date: '2026-02-30', time: null }

    expect(dueDayOf(due)).toBeNull()
    expect(dueLabel(due, TODAY, WORDS)).toBe('2026-02-30')
    expect(dueTone(due, TODAY, false)).toBe('neutral')
  })

  it('тон: прошёл - красный, сегодня - оранжевый, сделанное - спокойно', () => {
    expect(dueTone({ date: '2026-11-19', time: null }, TODAY, false)).toBe('danger')
    expect(dueTone({ date: '2026-11-20', time: null }, TODAY, false)).toBe('accent')
    expect(dueTone({ date: '2026-11-21', time: null }, TODAY, false)).toBe('neutral')
    expect(dueTone({ date: '2026-11-19', time: null }, TODAY, true)).toBe('neutral')
  })
})

describe('срок на плитке в дне недельного листа', () => {
  const inDay = (fields: Parameters<typeof cardOf>[1]) => dueInDay(cardOf('a', fields), TODAY)
  const daily = {
    every: 1,
    unit: 'day' as const,
    weekdays: [],
    start: '2026-11-20',
    fromDone: false,
  }

  it('день говорит шапка: остаются время, просрочка и повтор', () => {
    expect(inDay({})).toBeNull()
    expect(inDay({ due: { date: '2026-11-20', time: null } })).toBeNull()
    expect(inDay({ due: { date: '2026-11-20', time: '09:30' } })).toBe('time')
    expect(inDay({ due: { date: '2026-11-19', time: '09:30' } })).toBe('whole')
    expect(inDay({ due: { date: '2026-11-19', time: null }, done: true })).toBeNull()
    expect(inDay({ due: { date: '2026-11-20', time: null }, repeat: daily })).toBe('whole')
  })
})

describe('память свёрнутого', () => {
  it('давние дни уходят, недавние и колонки остаются', () => {
    const folds = { column: true, 'l_2026-09-01': false, 'l_2026-11-16': true, l_none: true }

    expect(Object.keys(keptFolds(folds, TODAY))).toEqual(['column', 'l_2026-11-16', 'l_none'])
  })
})

describe('раскрытые подзадачи на плитках (ADR 0296)', () => {
  it('раскрытая встаёт последней, свёрнутая уходит, давние - первыми', () => {
    const many = Object.fromEntries(
      Array.from({ length: 100 }, (_, at) => [`c${at}`, true as const]),
    )
    const more = keptSpread(many, 'new', true)

    expect(Object.keys(more)).toHaveLength(100)
    expect([more['c0'], more['c1'], more['new']]).toEqual([undefined, true, true])
    expect(keptSpread({ a: true, b: true }, 'a', false)).toEqual({ b: true })
  })
})

describe('повтор словами', () => {
  const rule = (patch: Partial<TrackerRepeat>): TrackerRepeat => ({
    every: 1,
    unit: 'day',
    weekdays: [],
    start: '2027-01-31',
    fromDone: false,
    ...patch,
  })
  const words = (patch: Partial<TrackerRepeat>) => {
    const { key, values } = repeatWords(rule(patch))

    return [key, values.count, values.days, values.day, values.date]
  }

  it('готовые правила и своё', () => {
    expect(words({})).toEqual(['daily', 1, 'Sun', '31st', 'Jan 31'])
    expect(words({ unit: 'week', weekdays: [1, 2, 3, 4, 5] })[0]).toBe('weekdays')
    expect(words({ unit: 'week', weekdays: [1, 2, 3, 4, 5, 6, 7] })[0]).toBe('daily')
    expect(words({ unit: 'week', every: 2, weekdays: [1, 4] })).toEqual([
      'weekly',
      2,
      'Mon, Thu',
      '31st',
      'Jan 31',
    ])
    expect(words({ unit: 'week' })[2]).toBe('Sun')
    expect(words({ unit: 'month' })[0]).toBe('monthly')
    expect(words({ unit: 'year', every: 3 })[0]).toBe('yearly')
    expect(words({ unit: 'month', fromDone: true })[0]).toBe('after.month')
  })
})
