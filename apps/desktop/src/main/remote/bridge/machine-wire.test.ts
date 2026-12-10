import { it, expect, describe } from 'vitest'

import type { AccountsState } from '@shared/accounts'

import { accountsWire, currentUsageWire } from './machine-wire'

const STATE: AccountsState = {
  current: '',
  accounts: [
    {
      id: '',
      alias: 'Main',
      email: 'main@example.com',
      plan: 'max',
      signedIn: true,
      external: false,
    },
  ],
  importable: [],
  signingIn: null,
  lastOutcome: null,
  usage: {
    '': {
      windows: [
        { group: 'weekly', model: '', percent: 20, resetsAt: 2_000, severity: 'normal' },
        { group: 'weekly', model: 'Fable', percent: 0, resetsAt: 2_000, severity: 'normal' },
      ],
      extra: null,
      fetchedAt: 500,
    },
  },
}

const modelsOf = (wire: { windows: { model: string }[] } | null | undefined) =>
  wire?.windows.map((window) => window.model)

describe('лимиты одной модели на телефоне', () => {
  it('выключены в настройках панели - телефону не идут ни в аккаунтах, ни у разговора', () => {
    expect(modelsOf(accountsWire(STATE, false).accounts[0]?.usage)).toEqual([''])
    expect(modelsOf(currentUsageWire(STATE, false))).toEqual([''])
  })

  it('включены - идут, как в окне IDE', () => {
    expect(modelsOf(accountsWire(STATE, true).accounts[0]?.usage)).toEqual(['', 'Fable'])
    expect(modelsOf(currentUsageWire(STATE, true))).toEqual(['', 'Fable'])
  })
})
