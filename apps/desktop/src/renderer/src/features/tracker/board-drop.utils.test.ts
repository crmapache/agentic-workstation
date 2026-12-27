import { it, expect, describe } from 'vitest'

import { placeOf, clipMark, landingOf } from './board-drop.utils'
import { cardOf, listOf, columnOf } from './tracker-fixture'
import { neighboursOf } from './tracker.utils'
import type { Rect } from './Board/Board.types'

/** Лист: в колонке g1 карточки a, a1, a2 и b, в g2 - c. */
const LIST = listOf('l', [
  columnOf(
    'g1',
    ['a', 'a1', 'a2', 'b'].map((id) => cardOf(id)),
  ),
  columnOf('g2', [cardOf('c')]),
])

const near = neighboursOf(LIST)
const RECT: Rect = { left: 100, top: 100, width: 200, height: 80 }

const cardHit = (id: string) => ({ kind: 'card' as const, id, groupId: 'g1', rect: RECT, gap: 12 })

describe('место броска карточки', () => {
  it('верхняя половина - перед ней, нижняя - перед следующей; линия посреди зазора', () => {
    const above = placeOf(cardHit('b'), 150, 110, { kind: 'card', id: 'c' }, near)

    expect(above?.place).toEqual({ kind: 'card', groupId: 'g1', beforeId: 'b' })
    expect(above?.mark).toEqual({ axis: 'h', x: 100, y: 94, length: 200 })
    expect(placeOf(cardHit('b'), 150, 170, { kind: 'card', id: 'c' }, near)).toMatchObject({
      place: { beforeId: null },
      mark: { y: 186 },
    })
    expect(placeOf(cardHit('a'), 290, 170, { kind: 'card', id: 'c' }, near)?.place).toEqual({
      kind: 'card',
      groupId: 'g1',
      beforeId: 'a1',
    })
  })

  it('на саму себя места нет', () => {
    expect(placeOf(cardHit('a'), 150, 140, { kind: 'card', id: 'a' }, near)).toBeNull()
  })

  it('колонка мимо карточек - в конец группы', () => {
    const group = { kind: 'group' as const, id: 'g2', end: RECT, gap: 12, next: null }

    expect(placeOf(group, 150, 300, { kind: 'card', id: 'a' }, near)?.place).toEqual({
      kind: 'card',
      groupId: 'g2',
      beforeId: null,
    })
  })
})

describe('место карточки там, где видно не всё', () => {
  const source = { kind: 'card' as const, id: 'c' }

  it('спрятанное за «Show more»: конец видимого - перед первой спрятанной', () => {
    const group = { kind: 'group' as const, id: 'g1', end: RECT, gap: 12, next: 'a2' }

    expect(placeOf(group, 150, 300, source, near)?.place).toMatchObject({ beforeId: 'a2' })
  })

  it('полоска принимает целиком, без линии; у колонки сделанного - первой', () => {
    expect(placeOf({ kind: 'whole', id: 'g1', next: 'a' }, 0, 0, source, near)).toEqual({
      place: { kind: 'card', groupId: 'g1', beforeId: 'a' },
      mark: null,
    })
  })

  it('карточки в ряд: левая половина - перед ней, линия вертикальная', () => {
    const hit = { ...cardHit('a1'), sideways: true }

    expect(placeOf(hit, 120, 170, source, near)).toEqual({
      place: { kind: 'card', groupId: 'g1', beforeId: 'a1' },
      mark: { axis: 'v', x: 94, y: 100, length: 80 },
    })
    expect(placeOf(hit, 280, 110, source, near)?.place).toMatchObject({ beforeId: 'a2' })
  })
})

describe('место колонки', () => {
  // Ряд: g1 - колонка шире своей шапки, g2 правее, зазор 16.
  const row = {
    kind: 'row' as const,
    listId: 'l',
    columns: [
      { id: 'g1', rect: { ...RECT, width: 500 }, head: RECT },
      { id: 'g2', rect: { ...RECT, left: 616 }, head: { ...RECT, left: 616 } },
    ],
    box: { left: 0, top: 50, width: 1000, height: 400 },
    end: { ...RECT, left: 832 },
    gap: 16,
  }

  it('по середине шапки, линия - посреди зазора во всю высоту ряда', () => {
    // Правее середины шапки, но левее середины широкой колонки - всё равно «после».
    expect(placeOf(row, 250, 140, { kind: 'group', id: 'g2' }, near)).toEqual({
      place: { kind: 'group', listId: 'l', beforeId: 'g2' },
      mark: { axis: 'v', x: 608, y: 50, length: 400 },
    })
    expect(placeOf(row, 120, 140, { kind: 'group', id: 'g2' }, near)?.place).toMatchObject({
      beforeId: 'g1',
    })
    // Правее всех колонок - в конец листа, линия - после последней.
    expect(placeOf(row, 900, 140, { kind: 'group', id: 'g1' }, near)).toMatchObject({
      place: { beforeId: null },
      mark: { x: 824 },
    })
  })

  it('пустой ряд - в конец листа у кнопки новой колонки', () => {
    const empty = { ...row, listId: 'l2', columns: [] }

    expect(placeOf(empty, 120, 140, { kind: 'group', id: 'g1' }, near)).toMatchObject({
      place: { kind: 'group', listId: 'l2', beforeId: null },
      mark: { x: 832 },
    })
  })
})

describe('линия места в пределах страницы', () => {
  const view: Rect = { left: 0, top: 100, width: 800, height: 500 }

  it('вертикальная режется по высоте и прижимается к краю', () => {
    expect(clipMark({ axis: 'v', x: 900, y: 0, length: 1000 }, view)).toEqual({
      axis: 'v',
      x: 800,
      y: 100,
      length: 500,
    })
  })

  it('горизонтальная режется по ширине; вовсе за краем - нулевой длины', () => {
    expect(clipMark({ axis: 'h', x: 700, y: 300, length: 200 }, view)).toMatchObject({
      x: 700,
      length: 100,
    })
    expect(clipMark({ axis: 'h', x: 900, y: 300, length: 200 }, view).length).toBe(0)
  })
})

describe('где карточка встанет на самом деле: сделанные - внизу (ADR 0295)', () => {
  const done = (id: string, doneAt: number) => cardOf(id, { done: true, doneAt })
  const board = neighboursOf(
    listOf('l', [
      columnOf('day', [cardOf('a'), cardOf('b'), done('new', 30), done('old', 10)]),
      columnOf('next', [cardOf('c'), done('mid', 20)]),
      columnOf('ready', [done('r1', 5), done('r2', 40)], { done: true }),
    ]),
  )
  const landing = (id: string, groupId: string, beforeId: string | null) => {
    const place = landingOf({ kind: 'card', id }, { kind: 'card', groupId, beforeId }, board)

    return place.kind === 'card' ? place.beforeId : undefined
  }

  it('открытая среди сделанных и в конце группы - под последней открытой', () => {
    expect(landing('c', 'day', 'old')).toBe('new')
    expect(landing('c', 'day', null)).toBe('new')
    expect(landing('c', 'day', 'b')).toBe('b')
  })

  it('сделанная в другой группе - среди сделанных по времени, где бы её ни бросили', () => {
    expect(landing('mid', 'day', 'a')).toBe('old')
    expect(landing('old', 'next', 'c')).toBeNull()
    expect(landing('new', 'next', null)).toBe('mid')
  })

  it('в своей группе сделанной двигаться некуда: место - её же', () => {
    expect(landing('old', 'day', 'a')).toBe('old')
  })

  it('колонка сделанного - порядком от руки, а из неё карточка выходит открытой', () => {
    expect(landing('r2', 'ready', 'r1')).toBe('r1')
    expect(landing('a', 'ready', null)).toBeNull()
    expect(landing('r2', 'day', 'b')).toBe('b')
    expect(landing('r2', 'day', 'old')).toBe('new')
  })

  it('доступная не ложится среди заблокированных, заблокированная - среди доступных (ADR 0300)', () => {
    const held = (id: string) =>
      cardOf(id, { obstacles: [{ id: 'o', text: 'access', done: false }], blocked: true })
    const near = neighboursOf(
      listOf('l', [
        columnOf('day', [cardOf('a'), cardOf('b'), held('h1'), held('h2'), done('old', 10)]),
        columnOf('next', [cardOf('c'), held('h3')]),
        columnOf('free', [cardOf('d'), done('x', 10)]),
      ]),
    )
    const at = (id: string, groupId: string, beforeId: string | null) => {
      const place = landingOf({ kind: 'card', id }, { kind: 'card', groupId, beforeId }, near)

      return place.kind === 'card' ? place.beforeId : undefined
    }

    // Доступная ниже своих - под последней доступной.
    expect(at('c', 'day', 'h2')).toBe('h1')
    expect(at('c', 'day', 'old')).toBe('h1')
    expect(at('c', 'day', null)).toBe('h1')
    // Заблокированная над доступными - первой среди своих, ниже сделанных - последней.
    expect(at('h3', 'day', 'a')).toBe('h1')
    expect(at('h3', 'day', 'h2')).toBe('h2')
    expect(at('h3', 'day', null)).toBe('old')
    expect(at('h3', 'free', 'd')).toBe('x')
    // Первой в своём ярусе она и так стоит: место - её же.
    expect(at('h1', 'day', 'a')).toBe('h1')
  })

  it('место на пустом дне, которого на доске ещё нет, и место колонки не меняются', () => {
    expect(landing('new', 'empty', null)).toBeNull()

    const place = { kind: 'group' as const, listId: 'l', beforeId: 'next' }

    expect(landingOf({ kind: 'group', id: 'day' }, place, board)).toBe(place)
  })
})
