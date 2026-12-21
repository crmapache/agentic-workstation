import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import { computerWho } from './ComputerBar.utils'

const t = ((key: string, options?: Record<string, string>) =>
  options ? `${key} ${JSON.stringify(options)}` : key) as unknown as TFunction

const computer = { state: 'working', provider: 'claude', project: '', said: '', inCall: false }

describe('чья работа на экране (ADR 0259)', () => {
  it('провайдер и проект; без проекта и без провайдера - короче', () => {
    expect(computerWho(t, { ...computer, project: 'Shop' })).toContain('computer.usingIn')
    expect(computerWho(t, computer)).toContain('computer.using ')
    expect(computerWho(t, { ...computer, provider: null })).toContain('computer.someone')
  })
})
