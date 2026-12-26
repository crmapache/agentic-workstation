import { it, expect, describe, afterEach } from 'vitest'

import type { VaultWire } from '@agentic-workstation/remote-protocol/vault-wire-types'

import { bridgeSetup, stopBridges } from '../__fixtures__/fake-bridge'
import { fakeDesk } from '../__fixtures__/fake-desk'
import { RECENT_PATH, PROJECT_PATH } from '../__fixtures__/fake-ide'
import { fakeVault } from '../__fixtures__/fake-vault'
import { loginDraft } from '../../secrets/secret-test-kit'
import { projectKey } from './project-keys'

afterEach(stopBridges)

const KEY = projectKey(PROJECT_PATH)

const dataOf = <T>(outcome: unknown): T => (outcome as { data: T }).data

const vaultSetup = async () => {
  const setup = bridgeSetup()
  const vault = await fakeVault()

  setup.ide.ports.desk = fakeDesk({ vault: vault.sources })

  return { ...setup, vault }
}

/** Запись, которую ИИ завёл без значений (vault_prepare): вход без пароля и ключ без значения. */
const prepared = {
  title: 'Stripe',
  kind: 'env' as const,
  urls: [],
  username: '',
  password: undefined,
  vars: [{ id: 'v1', name: 'STRIPE_KEY', value: '' }],
}

describe('хранилище с телефона (ADR 0260)', () => {
  it('записи без секретов: только «заполнено», ждущие человека первыми', async () => {
    const { command, vault } = await vaultSetup()

    await vault.save(
      loginDraft({
        fields: [
          { id: 'f1', name: 'PIN', hidden: true, value: '987654' },
          { id: 'f2', name: 'Account', hidden: false, value: '42' },
        ],
        totp: 'JBSWY3DPEHPK3PXP',
        note: 'recovery codes',
      }),
    )
    await vault.save(loginDraft(prepared))

    const list = dataOf<VaultWire>(await command('vault.list', { projectKey: KEY }))
    const wire = JSON.stringify(list)

    expect(list.entries.map((entry) => [entry.title, entry.waiting])).toEqual([
      ['Stripe', true],
      ['GitHub', false],
    ])
    expect(list.entries[1]).toMatchObject({
      username: 'me@example.org',
      hasPassword: true,
      hasTotp: true,
      hasNote: true,
      fields: [
        { name: 'PIN', hidden: true, filled: true, value: '' },
        { name: 'Account', hidden: false, filled: true, value: '42' },
      ],
    })
    for (const secret of ['hunter2-Very$ecret', '987654', 'JBSWY3DPEHPK3PXP', 'recovery codes'])
      expect(wire).not.toContain(secret)
  })

  it('список один на все папки - по имени, а не по местам, расставленным в окне', async () => {
    const { command, vault } = await vaultSetup()
    const zoom = await vault.save(loginDraft({ title: 'Zoom' }))
    const aws = await vault.save(loginDraft({ title: 'aws' }))

    await vault.kit.service.move(PROJECT_PATH, zoom, aws)

    const list = dataOf<VaultWire>(await command('vault.list', { projectKey: KEY }))

    expect(list.entries.map((entry) => entry.title)).toEqual(['aws', 'Zoom'])
  })

  it('вписать значение: только названное, прочие секреты остаются', async () => {
    const { command, vault } = await vaultSetup()
    const id = await vault.save(loginDraft({ ...prepared, title: 'Keys' }))
    const login = await vault.save(loginDraft({ note: 'keep me' }))

    expect(
      await command('vault.fill', {
        projectKey: KEY,
        entryId: id,
        vars: [{ id: 'v1', value: 'sk_test_123' }],
      }),
    ).toMatchObject({ ok: true })
    expect(
      await command('vault.fill', { projectKey: KEY, entryId: login, password: 'new-Pa55' }),
    ).toMatchObject({ ok: true })

    expect(vault.kit.book.get(id)?.vars).toMatchObject([
      { name: 'STRIPE_KEY', value: 'sk_test_123' },
    ])
    expect(vault.kit.book.get(login)).toMatchObject({
      password: 'new-Pa55',
      note: 'keep me',
      username: 'me@example.org',
    })
  })

  it('отказы: закрытый проект, чужая запись, пропавшее поле, пустая просьба', async () => {
    const { command, vault } = await vaultSetup()
    const id = await vault.save(loginDraft(prepared))
    const fill = (args: object) => command('vault.fill', { projectKey: KEY, entryId: id, ...args })

    expect(await command('vault.list', { projectKey: projectKey(RECENT_PATH) })).toMatchObject({
      ok: false,
      code: 'notOpen',
    })
    expect(
      await command('vault.fill', { projectKey: KEY, entryId: 'nope', password: 'x' }),
    ).toMatchObject({ ok: false, code: 'notFound' })
    expect(await fill({ vars: [{ id: 'gone', value: 'x' }] })).toMatchObject({
      code: 'refused',
      detail: 'vault.fieldGone',
    })
    expect(await fill({})).toMatchObject({ ok: false, code: 'badArgs' })
    expect(await fill({ totp: '!!!' })).toMatchObject({ code: 'refused', detail: 'vault.badTotp' })
    expect(vault.calls.filter((call) => call === 'save')).toHaveLength(1)
  })

  it('стол не поднялся - отказ своим словом', async () => {
    const { command, ide } = bridgeSetup()

    ide.ports.desk = { sources: null, tasks: 0, vault: 0 }

    expect(await command('vault.list', { projectKey: KEY })).toMatchObject({
      code: 'refused',
      detail: 'notSupported',
    })
  })
})
