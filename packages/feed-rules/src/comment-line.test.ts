import { it, expect, describe } from 'vitest'

import { splitLog, commentLine } from './comment-line'

describe('сделанная запись лога одной строкой (ADR 0298)', () => {
  it('первая фраза без разметки', () => {
    expect(commentLine('Стенд поставлен и отвечает.\n\nПодробности ниже.')).toBe(
      'Стенд поставлен и отвечает.',
    )
    expect(commentLine('\n\n**Решено:** берём `один` сервер')).toBe('Решено: берём один сервер')
    expect(commentLine('## Итог\nтекст')).toBe('Итог')
    expect(commentLine('- [x] Влить [PR 272](https://example.com/272)')).toBe('Влить PR 272')
    expect(commentLine('> сообщение Димы')).toBe('сообщение Димы')
  })

  it('черту, код и таблицу пропускает, из одних файлов - пусто', () => {
    expect(commentLine('---\n```\ncode\n```')).toBe('code')
    expect(commentLine('| a | b |\nслова')).toBe('слова')
    expect(commentLine('  \n')).toBe('')
  })

  it('открытые отдельно, свежие сверху', () => {
    const log = [
      { id: 1, status: null },
      { id: 2, status: 'open' },
      { id: 3, status: 'resolved' },
      { id: 4, status: 'open' },
      { id: 5 },
    ]
    const { open, done } = splitLog(log)

    expect(open.map((one) => one.id)).toEqual([4, 2])
    expect(done.map((one) => one.id)).toEqual([5, 3, 1])
  })
})
