import { it, expect, describe } from 'vitest'

import type { VaultEntryWire } from '@agentic-workstation/remote-protocol/vault-wire-types'

import { hostOf, vaultSections } from './vault.utils'

const entryOf = (over: Partial<VaultEntryWire>): VaultEntryWire => ({
  id: 'e',
  scope: 'project',
  folder: '',
  kind: 'login',
  title: 'GitHub',
  urls: [],
  username: '',
  hasPassword: true,
  hasTotp: false,
  hasNote: false,
  fields: [],
  vars: [],
  access: 'allow',
  usedAt: 0,
  waiting: false,
  ...over,
})

describe('список хранилища', () => {
  it('ждущие отдельно, поиск по имени, сайту и логину без регистра', () => {
    const vault = {
      available: true,
      cut: false,
      entries: [
        entryOf({ id: 'a', title: 'Stripe', waiting: true }),
        entryOf({ id: 'b', title: 'Bank', urls: ['https://bank.example'] }),
        entryOf({ id: 'c', title: 'Mail', username: 'anna@corp.example' }),
      ],
    }

    expect(vaultSections(vault, '').waiting.map((one) => one.id)).toEqual(['a'])
    expect(vaultSections(vault, 'BANK.ex').rest.map((one) => one.id)).toEqual(['b'])
    expect(vaultSections(vault, 'corp').rest.map((one) => one.id)).toEqual(['c'])
  })

  it('хост сайта - и у адреса без схемы', () => {
    expect(hostOf('https://github.com/login')).toBe('github.com')
    expect(hostOf('bank.example')).toBe('bank.example')
  })
})
