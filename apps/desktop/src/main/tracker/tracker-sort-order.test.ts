import { it, expect, describe } from 'vitest'

import { sortedIds } from './tracker-sort-order'

const task = (id: string, waits: string[] = [], done = false) => ({
  id,
  done,
  blockers: waits.map((one) => ({ id: one, number: null, title: one, done: false, queueId: null })),
  obstacles: [],
  subtasks: [],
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

    expect(sortedIds(tasks, ['a', 'b', 'd', 'c'])).toEqual(['c', 'b', 'a', 'd'])
  })

  it('заблокированная не поднимается над доступными, что бы модель ни ответила (ADR 0300)', () => {
    const held = {
      ...task('call'),
      subtasks: [{ id: 's', text: 'Ask', done: false, due: null, waits: 'answer' }],
    }

    expect(sortedIds([task('a'), held, task('b')], ['call', 'b', 'a'])).toEqual(['b', 'a', 'call'])
  })

  it('круг ожидания не вешает сортировку', () => {
    expect(sortedIds([task('a', ['b']), task('b', ['a'])], ['b', 'a'])).toEqual(['b', 'a'])
  })
})
