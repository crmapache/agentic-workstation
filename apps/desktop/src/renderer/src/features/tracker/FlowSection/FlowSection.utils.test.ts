import { it, expect, describe } from 'vitest'

import type { TrackerCard, TrackerFlow, TrackerGroup } from '@shared/tracker'

import { rowStartOf, spanInView, columnAlignedLeft } from './FlowSection.utils'

const card = (id: string, done: boolean): TrackerCard => ({
  id,
  number: null,
  title: id,
  subtitle: '',
  description: '',
  due: null,
  repeat: null,
  priority: 4,
  doing: false,
  done,
  doneAt: null,
  scenario: null,
  autoRun: false,
  autoRunFailure: null,
  autoRunSent: false,
  run: null,
  lock: null,
  blockedBy: [],
  obstacles: [],
  blockers: [],
  blocked: false,
  unblocks: [],
  comments: 0,
  checks: { open: 0, next: null },
})

const group = (id: string, tasks: TrackerGroup['tasks']): TrackerGroup => ({
  id,
  title: id,
  subtitle: '',
  day: null,
  tasks,
})

const flow = (groups: TrackerGroup[]): TrackerFlow => ({
  id: 'f',
  title: 'F',
  subtitle: '',
  groups,
})

/** Местная полночь 8 декабря 2026: «сегодня» доски в тестах. */
const TODAY = new Date(2026, 11, 8).getTime()

const dated = (id: string, date: string, fields: Partial<TrackerCard> = {}): TrackerCard => ({
  ...card(id, false),
  due: { date, time: null },
  ...fields,
})

describe('куда встаёт ряд при открытии', () => {
  it('к первой колонке, где есть невыполненное, - и не первым в ней', () => {
    expect(
      rowStartOf(
        flow([
          group('done', [card('a', true)]),
          group('chain', [card('b', true), card('b1', false)]),
          group('later', [card('c', false)]),
        ]),
        TODAY,
      ),
    ).toEqual({ kind: 'group', id: 'chain' })
  })

  it('пустая колонка не работа: её пропускают', () => {
    expect(
      rowStartOf(flow([group('empty', []), group('open', [card('a', false)])]), TODAY),
    ).toEqual({ kind: 'group', id: 'open' })
  })

  it('сделано всё - в конец ряда; колонок нет - в начало', () => {
    expect(rowStartOf(flow([group('done', [card('a', true)])]), TODAY)).toEqual({ kind: 'end' })
    expect(rowStartOf(flow([]), TODAY)).toBeNull()
  })

  it('карточек нет вовсе (неделя с пустыми днями) - в начало, а не к пустым выходным', () => {
    expect(
      rowStartOf(flow([group('mon', []), group('sat', []), group('sun', [])]), TODAY),
    ).toBeNull()
  })
})

describe('срок впереди ряд не держит', () => {
  it('карточку со сроком в будущем пропускают - ряд идёт к работе без срока', () => {
    expect(
      rowStartOf(
        flow([
          group('review', [card('a', true), dated('monthly', '2027-01-04')]),
          group('campaigns', [card('b', false)]),
        ]),
        TODAY,
      ),
    ).toEqual({ kind: 'group', id: 'campaigns' })
  })

  it('срок сегодня (и со временем позже) и просроченный - работа на сейчас', () => {
    expect(
      rowStartOf(
        flow([
          group('later', [dated('a', '2026-12-09')]),
          group('today', [{ ...card('b', false), due: { date: '2026-12-08', time: '23:30' } }]),
        ]),
        TODAY,
      ),
    ).toEqual({ kind: 'group', id: 'today' })
    expect(
      rowStartOf(
        flow([
          group('later', [dated('a', '2026-12-20')]),
          group('overdue', [dated('b', '2026-12-01')]),
        ]),
        TODAY,
      ),
    ).toEqual({ kind: 'group', id: 'overdue' })
  })

  it('колонка, где рядом со сроком впереди есть работа на сейчас, - цель', () => {
    expect(
      rowStartOf(
        flow([
          group('mixed', [dated('a', '2027-01-04'), card('b', false)]),
          group('next', [card('c', false)]),
        ]),
        TODAY,
      ),
    ).toEqual({ kind: 'group', id: 'mixed' })
  })

  it('карточка в работе - работа на сейчас, даже со сроком впереди', () => {
    expect(
      rowStartOf(
        flow([
          group('doing', [dated('a', '2027-01-04', { doing: true })]),
          group('open', [card('b', false)]),
        ]),
        TODAY,
      ),
    ).toEqual({ kind: 'group', id: 'doing' })
  })

  it('срок, который не читается датой, ряд держит: сказать, что он впереди, нечем', () => {
    expect(
      rowStartOf(
        flow([group('odd', [dated('a', 'someday')]), group('open', [card('b', false)])]),
        TODAY,
      ),
    ).toEqual({ kind: 'group', id: 'odd' })
  })

  it('вся работа впереди - к колонке ближайшего срока, из равных - к левой', () => {
    expect(
      rowStartOf(
        flow([
          group('march', [dated('a', '2027-03-01')]),
          group('january', [card('b', true), dated('b1', '2027-01-04')]),
          group('twin', [dated('c', '2027-01-04')]),
        ]),
        TODAY,
      ),
    ).toEqual({ kind: 'group', id: 'january' })
  })

  it('выполненная карточка со сроком сегодня - не работа', () => {
    expect(
      rowStartOf(
        flow([
          group('done', [dated('a', '2026-12-08', { done: true })]),
          group('later', [dated('b', '2026-12-10')]),
        ]),
        TODAY,
      ),
    ).toEqual({ kind: 'group', id: 'later' })
  })
})

describe('открытые пункты со сроком держат ряд (ADR 0237)', () => {
  const checked = (date: string) => ({ checks: { open: 1, next: { date, time: '12:00' } } })

  it('пункт к проверке сегодня или просроченный - работа сейчас, даже у карточки со сроком впереди', () => {
    expect(
      rowStartOf(
        flow([
          group('later', [dated('a', '2026-12-20')]),
          group('bank', [dated('b', '2026-12-31', checked('2026-12-07'))]),
          group('now', [card('c', false)]),
        ]),
        TODAY,
      ),
    ).toEqual({ kind: 'group', id: 'bank' })
  })

  it('и у сделанной карточки: дело закрыто, а ожидание осталось', () => {
    expect(
      rowStartOf(
        flow([
          group('done', [{ ...card('a', true), ...checked('2026-12-08') }]),
          group('later', [dated('b', '2026-12-10')]),
        ]),
        TODAY,
      ),
    ).toEqual({ kind: 'group', id: 'done' })
  })

  it('пункт впереди - карточка ждёт ближайшего из своего срока и срока пункта', () => {
    expect(
      rowStartOf(
        flow([
          group('own', [dated('a', '2026-12-12')]),
          group('check', [dated('b', '2026-12-31', checked('2026-12-10'))]),
        ]),
        TODAY,
      ),
    ).toEqual({ kind: 'group', id: 'check' })
  })
})

describe('место ряда - начало колонки', () => {
  const starts = [0, 280, 560, 840, 1120]

  it('колонка дальше конца прокрутки - встаёт ближайшая слева, целиком', () => {
    expect(columnAlignedLeft(starts, 840, 2000)).toBe(840)
    expect(columnAlignedLeft(starts, 1120, 1000)).toBe(840)
  })

  it('конец ряда - не обрезанная слева колонка, а начало последней, что влезает', () => {
    expect(columnAlignedLeft(starts, 1050, 1050)).toBe(840)
  })

  it('колонок нет или ряд не листается - начало', () => {
    expect(columnAlignedLeft([], 500, 900)).toBe(0)
    expect(columnAlignedLeft(starts, 840, 0)).toBe(0)
  })

  it('видна ли колонка целиком - с запасом на дробные пиксели', () => {
    expect(spanInView({ start: 280, end: 540 }, 280, 400)).toBe(true)
    expect(spanInView({ start: 279.6, end: 540 }, 280, 400)).toBe(true)
    expect(spanInView({ start: 560, end: 820 }, 280, 400)).toBe(false)
    expect(spanInView({ start: 0, end: 260 }, 280, 400)).toBe(false)
  })
})
