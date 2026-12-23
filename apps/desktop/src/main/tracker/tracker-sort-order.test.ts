import { it, expect, describe } from 'vitest'

import { sortedIds } from './tracker-sort-order'

const task = (id: string, waits: string[] = [], done = false) => ({
  id,
  done,
  blockers: waits.map((one) => ({ id: one, number: null, title: one, done: false, queueId: null })),
})

describe('порядок группы по ответу ИИ (ADR 0275)', () => {
  it('как назвала модель, сделанные - вниз', () => {
    expect(sortedIds([task('a'), task('b', [], true), task('c')], ['c', 'a'])).toEqual([
      'c',
      'a',
      'b',
    ])
  })

  it('забытые моделью и добавленные позже - за названными, как стояли', () => {
    expect(sortedIds([task('new'), task('a'), task('b'), task('z')], ['b', 'a'])).toEqual([
      'b',
      'a',
      'new',
      'z',
    ])
  })

  it('ждущая встаёт после той, кого ждёт, и по цепочке', () => {
    const tasks = [task('a', ['b']), task('b', ['c']), task('c'), task('d', ['elsewhere'])]

    expect(sortedIds(tasks, ['a', 'b', 'd', 'c'])).toEqual(['d', 'c', 'b', 'a'])
  })

  it('круг ожидания не вешает сортировку', () => {
    expect(sortedIds([task('a', ['b']), task('b', ['a'])], ['b', 'a'])).toEqual(['b', 'a'])
  })
})
