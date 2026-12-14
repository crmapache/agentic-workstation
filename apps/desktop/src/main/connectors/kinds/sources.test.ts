import { it, expect, describe } from 'vitest'

import { CONNECTOR_KINDS } from '@shared/connectors'

import { SecretsOf } from '../connector-secrets'
import { blankConnector } from '../connector-store'
import type { Vault } from '../../storage/vault'
import { NativeSource } from './native-tools'
import { RemoteMcpSource } from './remote-mcp'
import { hasSignIn, remoteUrlOf, createSource, signsInWithBrowser } from './sources'

const connector = (kind: 'atlassian' | 'todoist' | 'notion', auth: 'token' | null = null) => ({
  ...blankConnector({ id: kind, kind, label: 'Work', serverName: `${kind}-work` }),
  auth,
})

describe('встроенные коннекторы с официальным MCP', () => {
  it('адрес - официальный сервер типа', () => {
    expect(remoteUrlOf(connector('atlassian'), {})).toBe('https://mcp.atlassian.com/v1/mcp')
    expect(remoteUrlOf(connector('todoist', 'token'), {})).toBe('https://ai.todoist.net/mcp')
  })

  it('Jira & Confluence входит в браузере, Todoist - по токену', () => {
    expect(signsInWithBrowser(connector('atlassian'))).toBe(true)
    expect(signsInWithBrowser(connector('notion'))).toBe(true)
    expect(signsInWithBrowser(connector('todoist', 'token'))).toBe(false)
    expect(hasSignIn(connector('todoist', 'token'), {})).toBe(false)
    expect(hasSignIn(connector('todoist', 'token'), { bearer: 't' })).toBe(true)
  })
})

describe('каждый вид коннектора', () => {
  const blank = (kind: (typeof CONNECTOR_KINDS)[number]) =>
    blankConnector({ id: kind, kind, label: '', serverName: kind })
  const deps = {
    googleClient: () => null,
    shellEnv: () => Promise.resolve({}),
    version: '0',
    browser: null,
  }
  const secrets = new SecretsOf({ get: () => null } as unknown as Vault, 'x')

  it('источник без своих частей и без настройки: свои инструменты - пустые, остальное - по адресу', () => {
    const kinds = Object.fromEntries(
      CONNECTOR_KINDS.map((kind) => {
        const source = createSource(blank(kind), secrets, deps)

        return [
          kind,
          source instanceof NativeSource
            ? 'native'
            : source instanceof RemoteMcpSource
              ? 'remote'
              : 'other',
        ]
      }),
    )

    expect(kinds).toEqual({
      gmail: 'native',
      calendar: 'native',
      notion: 'remote',
      slack: 'remote',
      atlassian: 'remote',
      todoist: 'remote',
      playwright: 'remote',
      browser: 'native',
      computer: 'native',
      walkthrough: 'native',
      notifications: 'native',
      workstation: 'native',
      vault: 'native',
      mcp: 'remote',
      command: 'remote',
      http: 'remote',
    })
  })

  it('вход у пустого коннектора: есть ли и идёт ли он в браузере', () => {
    const signIn = Object.fromEntries(
      CONNECTOR_KINDS.map((kind) => [
        kind,
        [hasSignIn(blank(kind), {}), signsInWithBrowser(blank(kind))],
      ]),
    )

    expect(signIn).toEqual({
      gmail: [false, true],
      calendar: [false, true],
      notion: [false, true],
      slack: [false, true],
      atlassian: [false, true],
      todoist: [false, true],
      playwright: [true, false],
      browser: [true, false],
      computer: [true, false],
      walkthrough: [true, false],
      notifications: [true, false],
      workstation: [true, false],
      vault: [true, false],
      mcp: [false, true],
      command: [true, false],
      http: [false, false],
    })
  })
})
