import { it, expect, describe } from 'vitest'

import { slashQuery, matchCommands, matchArguments } from './slash'

const NAMES = ['task-review', 'review', 'task', 'compact']

const match = (query: string, limit = 50) => matchCommands(NAMES, query, (name) => name, limit)

describe('подсказка «/»', () => {
  it('команда читается только с начала и до пробела', () => {
    expect(slashQuery('/rev')).toBe('rev')
    expect(slashQuery('/')).toBe('')
    expect(slashQuery('/compact now')).toBeNull()
    expect(slashQuery('hi /review')).toBeNull()
  })

  it('сначала начинающиеся с набранного, потом содержащие', () => {
    expect(match('task')).toEqual(['task-review', 'task'])
    expect(match('view')).toEqual(['task-review', 'review'])
    expect(match('TASK')).toEqual(['task-review', 'task'])
  })

  it('пустой запрос - весь список; потолок режет и его', () => {
    expect(match('')).toEqual(NAMES)
    expect(match('', 2)).toEqual(['task-review', 'review'])
    expect(match('a', 1)).toEqual(['task-review'])
  })

  it('имя берётся из записи: у окна и телефона записи разные', () => {
    const commands = [{ id: 'task' }, { id: 'review' }]

    expect(matchCommands(commands, 're', (command) => command.id, 50)).toEqual([{ id: 'review' }])
  })
})

describe('matchArguments', () => {
  it('keeps the values that start with the typed text, case aside, up to the limit', () => {
    const values = ['opus', 'Opus-fast', 'sonnet', 'haiku']

    expect(matchArguments(values, 'OP', (value) => value, 10)).toEqual(['opus', 'Opus-fast'])
    expect(matchArguments(values, '', (value) => value, 2)).toEqual(['opus', 'Opus-fast'])
    expect(matchArguments(values, 'x', (value) => value, 10)).toEqual([])
  })
})
