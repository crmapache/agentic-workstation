import { it, expect, describe } from 'vitest'

import { byPlace, placesAfterMove } from './secret-order'

type Row = { id: string; title: string; rank: string }

/** Группа из букв: буква - и id, и имя; без мест она стоит по алфавиту. */
const groupOf = (letters: string): Row[] =>
  [...letters].map((id) => ({ id, title: id.toUpperCase(), rank: '' }))

const orderOf = (group: readonly Row[]) =>
  [...group]
    .sort(byPlace)
    .map((one) => one.id)
    .join('')

/** Перенести и вернуть группу с новыми местами и сколько записей тронуто. */
const moved = (group: readonly Row[], id: string, beforeId: string | null) => {
  const places = placesAfterMove(group, id, beforeId)
  const next = group.map((one) => ({ ...one, rank: places.get(one.id) ?? one.rank }))

  return { next, order: orderOf(next), touched: places.size }
}

describe('порядок записей хранилища', () => {
  it('без мест - алфавит без учёта регистра', () => {
    const rows = [
      { id: '1', title: 'stripe', rank: '' },
      { id: '2', title: 'AWS', rank: '' },
      { id: '3', title: 'Github', rank: '' },
    ]

    expect(orderOf(rows)).toBe('231')
  })

  it('поднять наверх - одна правка, остальные остаются алфавитным хвостом', () => {
    const { next, order, touched } = moved(groupOf('abcd'), 'd', 'a')

    expect({ order, touched }).toEqual({ order: 'dabc', touched: 1 })
    // Новая запись встаёт в хвост на своё место по алфавиту, а не в конец.
    expect(orderOf([...next, { id: 'x', title: 'Bb', rank: '' }])).toBe('dabxc')
  })

  it('в середину и в конец - места получают все, кто стоит выше', () => {
    expect(moved(groupOf('abcd'), 'd', 'b')).toMatchObject({ order: 'adbc', touched: 2 })
    expect(moved(groupOf('abcd'), 'a', null)).toMatchObject({ order: 'bcda', touched: 4 })
  })

  it('любая цепочка переносов встаёт ровно так, как её двигали', () => {
    let group = groupOf('abcdef')
    let expected = 'abcdef'
    const steps: [string, string | null][] = [
      ['f', 'a'],
      ['c', null],
      ['a', 'c'],
      ['f', 'e'],
      ['b', 'd'],
      ['e', 'b'],
      ['c', 'f'],
    ]

    for (const [id, beforeId] of steps) {
      const rest = expected.replace(id, '')
      const at = beforeId ? rest.indexOf(beforeId) : rest.length

      expected = rest.slice(0, at) + id + rest.slice(at)

      const step = moved(group, id, beforeId)

      group = step.next
      expect(step.order).toBe(expected)
    }
  })

  it('на своё же место - ничего не пишется', () => {
    expect(moved(groupOf('abc'), 'a', 'b').touched).toBe(0)
    expect(moved(groupOf('abc'), 'c', null).touched).toBe(0)
    expect(moved(groupOf('abc'), 'b', 'b').touched).toBe(0)
    expect(moved(groupOf('abc'), 'nope', 'a').touched).toBe(0)
  })

  it('одинаковые места с двух компьютеров разводятся при следующем переносе', () => {
    const group = [
      { id: 'a', title: 'A', rank: 'm' },
      { id: 'b', title: 'B', rank: 'm' },
      { id: 'c', title: 'C', rank: 't' },
    ]

    expect(moved(group, 'c', 'b').order).toBe('acb')
  })
})
