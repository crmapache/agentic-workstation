import { it, expect, describe } from 'vitest'

import type { SecretEntryView } from '@shared/secrets'
import { SERVICE_CATALOG } from '@shared/service-catalog.generated'

import { serviceLook, serviceIconIds } from '@agentic-workstation/ui/ServiceIcon.utils'

import { GENERAL_LOOKS } from './vault-icons.constants'
import { KIND_LOOKS } from './vault.constants'
import {
  groupIds,
  iconLook,
  siteHref,
  firstHost,
  ownerLook,
  iconOwnerOf,
  secondsLeft,
  matchesQuery,
  groupByFolder,
} from './vault.utils'
import { totpLabel } from './EntryDetails/EntryDetails.utils'
import { tileHost, tileDescription } from './VaultView/VaultView.utils'

const entry = (patch: Partial<SecretEntryView>): SecretEntryView => ({
  id: 'e1',
  scope: 'project',
  folder: null,
  kind: 'login',
  icon: null,
  title: 'GitHub',
  urls: [],
  username: '',
  hasPassword: false,
  hasTotp: false,
  hasNote: false,
  fields: [],
  vars: [],
  access: 'allow',
  favorite: false,
  createdAt: 0,
  updatedAt: 0,
  usedAt: 0,
  ...patch,
})

describe('значок записи', () => {
  const look = (patch: Partial<SecretEntryView>) => ownerLook(iconOwnerOf(entry(patch)))

  it('выбранный важнее подобранного', () => {
    expect(look({ title: 'Figma', icon: 'github' })).toBe(serviceLook('github'))
    expect(look({ title: 'Figma', icon: 'laptop' })).toBe(GENERAL_LOOKS.laptop)
    expect(look({ title: 'Figma' })).toBe(serviceLook('figma'))
  })

  it('значок из версии новее - подобранный, а неузнанная запись - значок вида', () => {
    expect(look({ title: 'Figma', icon: 'from-the-future' })).toBe(serviceLook('figma'))
    expect(look({ title: 'Something' })).toBe(KIND_LOOKS.login)
    expect(look({ title: 'Something', kind: 'note' })).toBe(KIND_LOOKS.note)
  })

  it('у каждого сервиса из списка есть рисунок, и лишних рисунков нет', () => {
    const listed = SERVICE_CATALOG.map((service) => service.id)

    expect(listed.filter((id) => !iconLook(id))).toEqual([])
    expect(serviceIconIds().toSorted()).toEqual(listed.toSorted())
  })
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
})

describe('папки раздела', () => {
  const banks = { id: 'f1', scope: 'project' as const, name: 'Banks' }
  const empty = { id: 'f2', scope: 'project' as const, name: 'Empty' }
  const shared = { id: 'f3', scope: 'everywhere' as const, name: 'Shared' }
  const folders = [banks, empty, shared]
  const list = [
    entry({ id: 'chase', title: 'Chase', folder: 'f1' }),
    entry({ id: 'bbva', title: 'BBVA', folder: 'f1' }),
    entry({ id: 'github', title: 'GitHub' }),
    entry({ id: 'lost', title: 'Lost', folder: 'gone' }),
    entry({ id: 'google', title: 'Google', scope: 'everywhere', folder: 'f3' }),
  ]
  const ids = (groups: ReturnType<typeof groupByFolder>) => ({
    folders: groups.folders.map((group) => [group.folder.name, group.entries.map((one) => one.id)]),
    loose: groups.loose.map((one) => one.id),
  })

  it('без поиска - все папки раздела, пустые тоже, и записи без папки, в порядке хранилища', () => {
    expect(ids(groupByFolder(list, folders, 'project', ''))).toEqual({
      folders: [
        ['Banks', ['chase', 'bbva']],
        ['Empty', []],
      ],
      loose: ['github', 'lost'],
    })
    expect(ids(groupByFolder(list, folders, 'everywhere', ''))).toEqual({
      folders: [['Shared', ['google']]],
      loose: [],
    })
  })

  it('с поиском - папки с найденным, а папка по имени - целиком', () => {
    expect(ids(groupByFolder(list, folders, 'project', 'chase'))).toEqual({
      folders: [['Banks', ['chase']]],
      loose: [],
    })
    expect(ids(groupByFolder(list, folders, 'project', 'bank'))).toEqual({
      folders: [['Banks', ['chase', 'bbva']]],
      loose: [],
    })
    expect(ids(groupByFolder(list, folders, 'project', 'git'))).toEqual({
      folders: [],
      loose: ['github'],
    })
  })
})

describe('группа записи', () => {
  it('соседи по папке или разделу, по порядку; записи нет - пусто', () => {
    const list = [
      entry({ id: 'a' }),
      entry({ id: 'b', folder: 'f1' }),
      entry({ id: 'c' }),
      entry({ id: 'd', scope: 'everywhere' }),
    ]

    expect(groupIds(list, 'c')).toEqual(['a', 'c'])
    expect(groupIds(list, 'b')).toEqual(['b'])
    expect(groupIds(list, 'gone')).toEqual([])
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
