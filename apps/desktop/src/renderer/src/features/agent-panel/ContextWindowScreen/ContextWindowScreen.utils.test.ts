import { it, expect, describe } from 'vitest'

import { contextWindowProblem } from '@shared/context-window'

import { exactTokens, parseTokens, windowLabel, isCustomWindow } from './ContextWindowScreen.utils'

describe('своё окно контекста', () => {
  it('читает число так, как его пишут: цифрами, с разделителями, с k и M', () => {
    expect(parseTokens('250000')).toBe(250_000)
    expect(parseTokens(' 250,000 ')).toBe(250_000)
    expect(parseTokens('250 000')).toBe(250_000)
    expect(parseTokens('250k')).toBe(250_000)
    expect(parseTokens('0.5M')).toBe(500_000)
    expect(parseTokens('1m')).toBe(1_000_000)
  })

  it('непонятное не угадывает, а называет причину', () => {
    for (const typed of ['', 'auto', '2,5', '1.5', '-200000', '250kk', '1e6'])
      expect(contextWindowProblem(parseTokens(typed))).toBe('notNumber')

    // В Claude Code «200» - сокращение от 200k; здесь это 200 токенов, и поле об этом скажет.
    expect(contextWindowProblem(parseTokens('200'))).toBe('tooSmall')
    expect(contextWindowProblem(parseTokens('99999'))).toBe('tooSmall')
    expect(contextWindowProblem(parseTokens('100000'))).toBeNull()
    expect(contextWindowProblem(parseTokens('2M'))).toBe('tooBig')
  })

  it('подпись - без округления: показанное равно тому, что действует', () => {
    expect(windowLabel(1_000_000)).toBe('1M')
    expect(windowLabel(400_000)).toBe('400k')
    expect(windowLabel(123_456)).toBe('123,456')
    expect(exactTokens(250_000)).toBe('250,000')
  })

  it('своё - только то, чего нет в списке', () => {
    expect(isCustomWindow(null)).toBe(false)
    expect(isCustomWindow(400_000)).toBe(false)
    expect(isCustomWindow(500_000)).toBe(true)
  })
})
