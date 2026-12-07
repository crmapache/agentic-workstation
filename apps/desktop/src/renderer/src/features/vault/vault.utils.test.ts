import { it, expect, describe } from 'vitest'

import type { SecretEntryView } from '@shared/secrets'

import {
  siteHref,
  firstHost,
  secondsLeft,
  matchesQuery,
  splitByScope,
  filterEntries,
} from './vault.utils'
import { totpLabel } from './EntryDetails/EntryDetails.utils'
import { tileHost, tileDescription } from './VaultView/VaultView.utils'

const entry = (patch: Partial<SecretEntryView>): SecretEntryView => ({
  id: 'e1',
  scope: 'project',
  kind: 'login',
  title: 'GitHub',
  urls: [],
  username: '',
  hasPassword: false,
  hasTotp: false,
  hasNote: false,
  fields: [],
  vars: [],
  access: 'allow',
  createdAt: 0,
  updatedAt: 0,
  usedAt: 0,
  ...patch,
})

describe('поиск по хранилищу', () => {
  it('ищет по имени, сайту, логину и имени переменной без учёта регистра', () => {
    const login = entry({ urls: ['https://github.com/login'], username: 'octo@cat.dev' })
    const keys = entry({
      kind: 'env',
      title: 'OpenAI',
      vars: [{ id: 'v', name: 'OPENAI_API_KEY', filled: true }],
    })

    expect(matchesQuery(login, 'git')).toBe(true)
    expect(matchesQuery(login, 'GITHUB.COM')).toBe(true)
    expect(matchesQuery(login, 'octo')).toBe(true)
    expect(matchesQuery(keys, 'api_key')).toBe(true)
    expect(matchesQuery(login, 'gitlab')).toBe(false)
  })

  it('пустой поиск пропускает всё, а записи идут по алфавиту без учёта регистра', () => {
    const list = [
      entry({ id: 'b', title: 'stripe' }),
      entry({ id: 'a', title: 'AWS' }),
      entry({ id: 'c', title: 'Github' }),
    ]

    expect(filterEntries(list, '  ').map((one) => one.id)).toEqual(['a', 'c', 'b'])
    expect(filterEntries(list, 'hub').map((one) => one.id)).toEqual(['c'])
  })

  it('делит записи на свои и общие', () => {
    const own = entry({ id: 'own' })
    const shared = entry({ id: 'shared', scope: 'everywhere' })

    expect(splitByScope([own, shared])).toEqual({ project: [own], everywhere: [shared] })
  })
})

describe('сайты записи', () => {
  it('первый хост - у первого адреса, который им является', () => {
    expect(firstHost({ urls: ['not a site', 'www.GitHub.com/login'] })).toBe('github.com')
    expect(firstHost({ urls: [] })).toBeNull()
  })

  it('ссылка получает https, а не адрес остаётся текстом', () => {
    expect(siteHref('github.com')).toBe('https://github.com')
    expect(siteHref('http://localhost:3000')).toBe('http://localhost:3000')
    expect(siteHref('javascript:alert(1)')).toBeNull()
    expect(siteHref('ftp://files.example.com')).toBeNull()
  })
})

describe('плитка записи', () => {
  it('логин показывает логин, а сайт - строкой ниже; без логина - сайт', () => {
    const withUser = entry({ urls: ['github.com'], username: 'octo' })
    const withoutUser = entry({ urls: ['github.com'] })

    expect(tileDescription(withUser)).toBe('octo')
    expect(tileHost(withUser)).toBe('github.com')
    expect(tileDescription(withoutUser)).toBe('github.com')
    expect(tileHost(withoutUser)).toBeNull()
  })

  it('ключи API показывают имена переменных, заметка - ничего', () => {
    const keys = entry({
      kind: 'env',
      vars: [
        { id: 'a', name: 'A_KEY', filled: true },
        { id: 'b', name: 'B_KEY', filled: false },
      ],
    })

    expect(tileDescription(keys)).toBe('A_KEY, B_KEY')
    expect(tileDescription(entry({ kind: 'note', username: 'leftover' }))).toBe('')
  })
})

describe('время и код', () => {
  it('секунды до срока округляются вверх и не уходят в минус', () => {
    expect(secondsLeft(10_500, 10_000)).toBe(1)
    expect(secondsLeft(40_000, 10_000)).toBe(30)
    expect(secondsLeft(9_000, 10_000)).toBe(0)
  })

  it('код 2FA делится на две половины', () => {
    expect(totpLabel('123456')).toBe('123 456')
    expect(totpLabel('12345678')).toBe('1234 5678')
    expect(totpLabel('12345')).toBe('12345')
  })
})
