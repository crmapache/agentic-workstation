import { it, expect, describe } from 'vitest'

import { cardOf, listOf, columnOf } from '../tracker-fixture'
import { neighboursOf } from '../tracker.utils'
import { opOf, stepPlace, chatChipOf, isSamePlace } from './Board.utils'

/** Лист: в колонке g1 карточки a, a1, a2 и b, в g2 - c. */
const LIST = listOf('l', [
  columnOf(
    'g1',
    ['a', 'a1', 'a2', 'b'].map((id) => cardOf(id)),
  ),
  columnOf('g2', [cardOf('c')]),
])

const near = neighboursOf(LIST)

describe('своё место', () => {
  it('бросок на своё же место ничего не меняет', () => {
    expect(
      isSamePlace({ kind: 'card', id: 'a' }, { kind: 'card', groupId: 'g1', beforeId: 'a1' }, near),
    ).toBe(true)
    expect(
      isSamePlace({ kind: 'card', id: 'b' }, { kind: 'card', groupId: 'g2', beforeId: null }, near),
    ).toBe(false)
    expect(
      isSamePlace(
        { kind: 'group', id: 'g2' },
        { kind: 'group', listId: 'l', beforeId: null },
        near,
      ),
    ).toBe(true)
  })
})

describe('шаг клавишами и меню', () => {
  it('карточка и колонка двигаются на шаг; у края - некуда', () => {
    expect(stepPlace(LIST, { kind: 'card', id: 'a' }, 1)).toMatchObject({ beforeId: 'a2' })
    expect(stepPlace(LIST, { kind: 'card', id: 'a' }, -1)).toBeNull()
    expect(stepPlace(LIST, { kind: 'card', id: 'a2' }, -1)).toEqual({
      kind: 'card',
      groupId: 'g1',
      beforeId: 'a1',
    })
    expect(stepPlace(LIST, { kind: 'group', id: 'g2' }, -1)).toEqual({
      kind: 'group',
      listId: 'l',
      beforeId: 'g1',
    })
    expect(stepPlace(LIST, { kind: 'group', id: 'g2' }, 1)).toBeNull()
  })

  it('открытая двигается среди открытых, сделанная стоит по времени (ADR 0295)', () => {
    const list = listOf('l', [
      columnOf('g', [cardOf('a'), cardOf('b'), cardOf('c', { done: true, doneAt: 1 })]),
      columnOf('ready', [cardOf('x', { done: true }), cardOf('y', { done: true })], { done: true }),
    ])

    expect(stepPlace(list, { kind: 'card', id: 'a' }, 1)).toMatchObject({ beforeId: null })
    expect(stepPlace(list, { kind: 'card', id: 'b' }, 1)).toBeNull()
    expect(stepPlace(list, { kind: 'card', id: 'c' }, -1)).toBeNull()
    expect(stepPlace(list, { kind: 'card', id: 'y' }, -1)).toMatchObject({ beforeId: 'x' })
  })

  it('заблокированная двигается среди заблокированных, доступная - среди доступных (ADR 0300)', () => {
    const held = { obstacles: [{ id: 'o', text: 'access', done: false }], blocked: true }
    const list = listOf('l', [
      columnOf('g', [cardOf('a'), cardOf('b'), cardOf('h1', held), cardOf('h2', held)]),
    ])

    expect(stepPlace(list, { kind: 'card', id: 'b' }, 1)).toBeNull()
    expect(stepPlace(list, { kind: 'card', id: 'h1' }, -1)).toBeNull()
    expect(stepPlace(list, { kind: 'card', id: 'h2' }, -1)).toMatchObject({ beforeId: 'h1' })
    expect(stepPlace(list, { kind: 'card', id: 'h1' }, 1)).toMatchObject({ beforeId: null })
  })

  it('правка броска', () => {
    expect(
      opOf({ kind: 'group', id: 'g2' }, { kind: 'group', listId: 'l', beforeId: 'g1' }),
    ).toEqual({ kind: 'group.move', id: 'g2', listId: 'l', beforeId: 'g1' })
    expect(
      opOf({ kind: 'card', id: 'a' }, { kind: 'card', groupId: 'l_2026-12-24', beforeId: null }),
    ).toEqual({ kind: 'card.move', id: 'a', groupId: 'l_2026-12-24', beforeId: null })
  })
})

describe('бросок в чат (ADR 0127, 0230)', () => {
  it('карточка - чипом карточки, колонка - чипом группы со всеми задачами, чужой id - ничем', () => {
    expect(chatChipOf(LIST, 'b')).toMatchObject({ kind: 'card', value: 'b' })
    expect(chatChipOf(LIST, 'g1')).toEqual({
      kind: 'group',
      value: 'g1',
      text: [
        'G1 · 4 tasks',
        'a - to do - aw://tracker/card/a',
        'a1 - to do - aw://tracker/card/a1',
        'a2 - to do - aw://tracker/card/a2',
        'b - to do - aw://tracker/card/b',
      ].join('\n'),
    })
    expect(chatChipOf(LIST, 'gone')).toBeNull()
  })
})
