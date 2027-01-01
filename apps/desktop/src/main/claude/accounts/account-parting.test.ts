import { it, expect, describe } from 'vitest'

import { partStranger } from './account-parting'
import type { StoredAccount, StoredAccounts } from './account-store'
import { blankAccount } from './account-store'

const WORK = '00000000000000aa'
const OTHER = '00000000000000bb'
const LEFT = '00000000000000cc'

const account = (id: string, patch: Partial<StoredAccount> = {}): StoredAccount => ({
  ...blankAccount(id, `/d/${id}`, 1),
  ...patch,
})

const stored = (patch: Partial<StoredAccounts> = {}): StoredAccounts => ({
  current: WORK,
  own: WORK,
  defaultAlias: 'Main',
  accounts: [
    account(WORK, { alias: 'Work', email: 'me@team.io', orgUuid: 'team', plan: 'team', seal: '1' }),
    account(OTHER, { alias: 'Home', email: 'me@home.io', orgUuid: 'home' }),
  ],
  ...patch,
})

const stranger = {
  who: { email: 'me@client.io', orgUuid: 'client', accountUuid: '' },
  plan: 'enterprise',
  stamp: '2',
  now: 50,
}

describe('под строкой чужой вход', () => {
  it('хранилище остаётся за чужим, имя и работа уходят с прежним в пустую строку', () => {
    const parted = partStranger(stored(), WORK, { id: LEFT, drawer: '/d/fresh' }, stranger)

    expect(parted).toMatchObject({ current: LEFT, own: LEFT, defaultAlias: 'Main' })
    expect(parted.accounts).toEqual([
      account(LEFT, {
        drawer: '/d/fresh',
        alias: 'Work',
        email: 'me@team.io',
        orgUuid: 'team',
        plan: 'team',
      }),
      account(WORK, {
        email: 'me@client.io',
        orgUuid: 'client',
        plan: 'enterprise',
        seal: '2',
        addedAt: 50,
      }),
      stored().accounts[1],
    ])
  })

  it('чаты шли на другом аккаунте - там и остаются', () => {
    const parted = partStranger(
      stored({ current: OTHER, own: OTHER }),
      WORK,
      { id: LEFT, drawer: '/d/fresh' },
      stranger,
    )

    expect(parted).toMatchObject({ current: OTHER, own: OTHER })
  })
})
