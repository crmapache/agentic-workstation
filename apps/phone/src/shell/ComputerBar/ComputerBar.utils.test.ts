import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import { computerWho, computerNote } from './ComputerBar.utils'

const t = ((key: string, options?: Record<string, string>) =>
  options ? `${key} ${JSON.stringify(options)}` : key) as unknown as TFunction

const computer = { state: 'working', provider: 'claude', project: 'Shop', said: '', inCall: false }

describe('чья работа на экране (ADR 0259)', () => {
  it('провайдер, а без него - «ИИ»', () => {
    expect(computerWho(t, computer)).toContain('push.providers.claude')
    expect(computerWho(t, { ...computer, provider: null })).toContain('computer.someone')
  })

  it('просит экран - так и говорит (ADR 0322)', () => {
    expect(computerWho(t, { ...computer, state: 'asking' })).toContain('computer.asking')
  })

  it('вторая строка - проект и слова модели, на паузе - пауза, нечего сказать - пусто', () => {
    expect(computerNote(t, { ...computer, said: 'Open Safari' })).toBe('Shop · Open Safari')
    expect(computerNote(t, { ...computer, said: 'x', state: 'paused' })).toBe(
      'Shop · computer.paused',
    )
    expect(computerNote(t, { ...computer, project: '' })).toBe('')
  })
})
