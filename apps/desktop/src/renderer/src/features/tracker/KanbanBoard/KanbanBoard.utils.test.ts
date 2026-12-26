import { it, expect, describe } from 'vitest'

import type { TrackerCard } from '@shared/tracker'

import { cardOf, columnOf } from '../tracker-fixture'
import { boardStartOf } from './KanbanBoard.utils'

const card = (id: string, done: boolean): TrackerCard => cardOf(id, { done })

/** Местная полночь 8 декабря 2026: «сегодня» доски в тестах. */
const TODAY = new Date(2026, 11, 8).getTime()

const dated = (id: string, date: string, fields: Partial<TrackerCard> = {}): TrackerCard => ({
  ...card(id, false),
  due: { date, time: null },
  ...fields,
})

describe('куда встаёт доска при открытии', () => {
  it('к первой колонке, где есть невыполненное, - и не первым в ней', () => {
    expect(
      boardStartOf(
        [
          columnOf('done', [card('a', true)]),
          columnOf('chain', [card('b', true), card('b1', false)]),
          columnOf('later', [card('c', false)]),
        ],
        TODAY,
      ),
    ).toEqual({ kind: 'column', id: 'chain' })
  })

  it('пустая колонка не работа: её пропускают', () => {
    expect(
      boardStartOf([columnOf('empty', []), columnOf('open', [card('a', false)])], TODAY),
    ).toEqual({ kind: 'column', id: 'open' })
  })

  it('сделано всё - в конец; колонок нет - в начало', () => {
    expect(boardStartOf([columnOf('done', [card('a', true)])], TODAY)).toEqual({ kind: 'end' })
    expect(boardStartOf([], TODAY)).toBeNull()
  })

  it('карточек нет вовсе (неделя с пустыми днями) - в начало, а не к пустым выходным', () => {
    expect(
      boardStartOf([columnOf('mon', []), columnOf('sat', []), columnOf('sun', [])], TODAY),
    ).toBeNull()
  })
})

describe('срок впереди доску не держит', () => {
  it('карточку со сроком в будущем пропускают - доска идёт к работе без срока', () => {
    expect(
      boardStartOf(
        [
          columnOf('review', [card('a', true), dated('monthly', '2027-01-04')]),
          columnOf('campaigns', [card('b', false)]),
        ],
        TODAY,
      ),
    ).toEqual({ kind: 'column', id: 'campaigns' })
  })

  it('срок сегодня (и со временем позже) и просроченный - работа на сейчас', () => {
    expect(
      boardStartOf(
        [
          columnOf('later', [dated('a', '2026-12-09')]),
          columnOf('today', [{ ...card('b', false), due: { date: '2026-12-08', time: '23:30' } }]),
        ],
        TODAY,
      ),
    ).toEqual({ kind: 'column', id: 'today' })
    expect(
      boardStartOf(
        [
          columnOf('later', [dated('a', '2026-12-20')]),
          columnOf('overdue', [dated('b', '2026-12-01')]),
        ],
        TODAY,
      ),
    ).toEqual({ kind: 'column', id: 'overdue' })
  })

  it('колонка, где рядом со сроком впереди есть работа на сейчас, - цель', () => {
    expect(
      boardStartOf(
        [
          columnOf('mixed', [dated('a', '2027-01-04'), card('b', false)]),
          columnOf('next', [card('c', false)]),
        ],
        TODAY,
      ),
    ).toEqual({ kind: 'column', id: 'mixed' })
  })

  it('карточка в работе - работа на сейчас, даже со сроком впереди', () => {
    expect(
      boardStartOf(
        [
          columnOf('doing', [dated('a', '2027-01-04', { doing: true })]),
          columnOf('open', [card('b', false)]),
        ],
        TODAY,
      ),
    ).toEqual({ kind: 'column', id: 'doing' })
  })

  it('срок, который не читается датой, ряд держит: сказать, что он впереди, нечем', () => {
    expect(
      boardStartOf(
        [columnOf('odd', [dated('a', 'someday')]), columnOf('open', [card('b', false)])],
        TODAY,
      ),
    ).toEqual({ kind: 'column', id: 'odd' })
  })

  it('вся работа впереди - к колонке ближайшего срока, из равных - к левой', () => {
    expect(
      boardStartOf(
        [
          columnOf('march', [dated('a', '2027-03-01')]),
          columnOf('january', [card('b', true), dated('b1', '2027-01-04')]),
          columnOf('twin', [dated('c', '2027-01-04')]),
        ],
        TODAY,
      ),
    ).toEqual({ kind: 'column', id: 'january' })
  })

  it('выполненная карточка со сроком сегодня - не работа', () => {
    expect(
      boardStartOf(
        [
          columnOf('done', [dated('a', '2026-12-08', { done: true })]),
          columnOf('later', [dated('b', '2026-12-10')]),
        ],
        TODAY,
      ),
    ).toEqual({ kind: 'column', id: 'later' })
  })
})

describe('открытые пункты со сроком держат доску (ADR 0237)', () => {
  const checked = (date: string) => ({ checks: { open: 1, next: { date, time: '12:00' } } })

  it('пункт к проверке сегодня или просроченный - работа сейчас, даже у карточки со сроком впереди', () => {
    expect(
      boardStartOf(
        [
          columnOf('later', [dated('a', '2026-12-20')]),
          columnOf('bank', [dated('b', '2026-12-31', checked('2026-12-07'))]),
          columnOf('now', [card('c', false)]),
        ],
        TODAY,
      ),
    ).toEqual({ kind: 'column', id: 'bank' })
  })

  it('и у сделанной карточки: дело закрыто, а ожидание осталось', () => {
    expect(
      boardStartOf(
        [
          columnOf('done', [{ ...card('a', true), ...checked('2026-12-08') }]),
          columnOf('later', [dated('b', '2026-12-10')]),
        ],
        TODAY,
      ),
    ).toEqual({ kind: 'column', id: 'done' })
  })

  it('пункт впереди - карточка ждёт ближайшего из своего срока и срока пункта', () => {
    expect(
      boardStartOf(
        [
          columnOf('own', [dated('a', '2026-12-12')]),
          columnOf('check', [dated('b', '2026-12-31', checked('2026-12-10'))]),
        ],
        TODAY,
      ),
    ).toEqual({ kind: 'column', id: 'check' })
  })
})
