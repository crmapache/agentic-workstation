import { it, expect, describe } from 'vitest'

import { byRank, rerank, rankBefore, rankBetween } from './sync-rank'

describe('rankBetween', () => {
  it('всегда строго между соседями', () => {
    const cases: [string | null, string | null][] = [
      [null, null],
      [null, 'i'],
      ['i', null],
      ['a', 'b'],
      ['a', 'a1'],
      ['az', 'b'],
      ['zz', null],
      [null, '01'],
      ['0001', '0002'],
    ]

    for (const [after, before] of cases) {
      const rank = rankBetween(after, before)

      if (after !== null) expect(rank > after).toBe(true)
      if (before !== null) expect(rank < before).toBe(true)
      expect(rank.endsWith('0')).toBe(false)
    }
  })

  it('сотня вставок в одно место держит порядок и не раздувает строку', () => {
    const list: string[] = [rankBetween(null, null)]

    list.push(rankBetween(list[0] ?? null, null))

    for (let index = 0; index < 100; index += 1) {
      list.splice(1, 0, rankBetween(list[0] ?? null, list[1] ?? null))
    }

    expect([...list].sort()).toEqual(list)
    expect(Math.max(...list.map((rank) => rank.length))).toBeLessThan(30)
  })

  it('вставки в начало и в конец', () => {
    let first = rankBetween(null, null)
    let last = first

    for (let index = 0; index < 50; index += 1) {
      const head = rankBetween(null, first)
      const tail = rankBetween(last, null)

      expect(head < first && tail > last).toBe(true)
      first = head
      last = tail
    }
  })
})

describe('rankBefore', () => {
  const list = [
    { id: 'a', rank: 'b' },
    { id: 'b', rank: 'd' },
  ]

  it('перед найденным и в конец', () => {
    expect(rankBefore(list, 'a') < 'b').toBe(true)
    expect(rankBefore(list, 'b') > 'b' && rankBefore(list, 'b') < 'd').toBe(true)
    expect(rankBefore(list, null) > 'd').toBe(true)
    expect(rankBefore(list, 'missing') > 'd').toBe(true)
    expect(rankBefore([], null)).toBeTruthy()
  })

  it('равное место решает id', () => {
    const items = [
      { id: 'y', rank: 'm' },
      { id: 'x', rank: 'm' },
    ]

    expect(items.sort(byRank).map((item) => item.id)).toEqual(['x', 'y'])
  })
})

describe('rerank', () => {
  const ranks = { a: 'b', b: 'd', c: 'f', d: 'h', e: 'j' } as const
  const listOf = (order: string) =>
    [...order].map((id) => ({ id, rank: ranks[id as keyof typeof ranks] }))
  /** Порядок после правки мест - как его прочитает доска. */
  const after = (order: string) => {
    const moved = rerank(listOf(order))
    const list = listOf(order).map((one) => ({ ...one, rank: moved.get(one.id) ?? one.rank }))

    return {
      order: list
        .sort(byRank)
        .map((one) => one.id)
        .join(''),
      moved: moved.size,
    }
  }

  it('встаёт заданный порядок, а трогает только тех, кто сдвинулся', () => {
    expect(after('abcde')).toEqual({ order: 'abcde', moved: 0 })
    expect(after('eabcd')).toEqual({ order: 'eabcd', moved: 1 })
    expect(after('bcdea')).toEqual({ order: 'bcdea', moved: 1 })
    expect(after('edcba')).toEqual({ order: 'edcba', moved: 4 })
    expect(after('cadbe').order).toBe('cadbe')
    expect(rerank([]).size).toBe(0)
  })

  it('одно место у двух задач (вставки с двух машин) порядку не мешает', () => {
    const list = [
      { id: 'y', rank: 'm' },
      { id: 'x', rank: 'm' },
      { id: 'z', rank: 'c' },
    ]
    const moved = rerank(list)
    const sorted = list.map((one) => ({ ...one, rank: moved.get(one.id) ?? one.rank })).sort(byRank)

    expect(sorted.map((one) => one.id)).toEqual(['y', 'x', 'z'])
  })
  it('пустое место - ещё не расставлено: своё получает всегда, расставленные стоят где стояли', () => {
    const list = [
      { id: 'a', rank: '' },
      { id: 'b', rank: 'm' },
      { id: 'c', rank: '' },
    ]
    const moved = rerank(list)
    const sorted = list.map((one) => ({ ...one, rank: moved.get(one.id) ?? one.rank })).sort(byRank)

    expect([...moved.keys()]).toEqual(['a', 'c'])
    expect(sorted.map((one) => one.id)).toEqual(['a', 'b', 'c'])
    expect(rerank([{ id: 'a', rank: '' }]).get('a')).toBeTruthy()
  })
})
