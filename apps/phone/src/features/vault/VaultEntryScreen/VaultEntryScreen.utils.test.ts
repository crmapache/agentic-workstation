import { it, expect, describe } from 'vitest'

import type { VaultEntryWire } from '@agentic-workstation/remote-protocol/vault-wire-types'

import { formOf, fillArgs } from './VaultEntryScreen.utils'

const entry: VaultEntryWire = {
  id: 'e1',
  scope: 'project',
  folder: '',
  kind: 'login',
  title: 'GitHub',
  urls: ['https://github.com'],
  username: 'me@example.org',
  hasPassword: true,
  hasTotp: false,
  hasNote: false,
  fields: [
    { id: 'f1', name: 'Account', hidden: false, filled: true, value: '42' },
    { id: 'f2', name: 'PIN', hidden: true, filled: false, value: '' },
  ],
  vars: [{ id: 'v1', name: 'API_KEY', filled: false }],
  access: 'allow',
  usedAt: 0,
  waiting: false,
}

describe('что уходит с экрана записи (ADR 0260)', () => {
  it('нетронутая форма - нечего отправлять', () => {
    expect(fillArgs('p-1', entry, formOf(entry))).toBeNull()
  })

  it('только набранное: пустое не стирает, открытое поле - если стало другим', () => {
    const form = {
      ...formOf(entry),
      password: 'n3w pass',
      fields: { f1: '42', f2: '1234' },
      vars: { v1: 'sk_1', v2: '' },
    }

    expect(fillArgs('p-1', entry, form)).toEqual({
      projectKey: 'p-1',
      entryId: 'e1',
      password: 'n3w pass',
      fields: [{ id: 'f2', value: '1234' }],
      vars: [{ id: 'v1', value: 'sk_1' }],
    })
  })

  it('логин - только непустой и другой', () => {
    expect(fillArgs('p-1', entry, { ...formOf(entry), username: ' ' })).toBeNull()
    expect(fillArgs('p-1', entry, { ...formOf(entry), username: 'you@example.org' })).toMatchObject(
      {
        username: 'you@example.org',
      },
    )
  })
})
