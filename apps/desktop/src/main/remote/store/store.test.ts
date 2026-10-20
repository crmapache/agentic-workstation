import { it, expect, describe } from 'vitest'

import type { JsonFile } from '../../storage/json-file'
import {
  withDevice,
  withRevoked,
  isSecureRelay,
  parseStoredRemote,
  REVOKED_REMEMBERED,
} from './remote-state'
import type { StoredRemote } from './remote-state'
import { RemoteStore } from './remote-store'

const ID = 'A'.repeat(22)

const device = { id: ID, label: 'iPhone', fingerprint: 'ABCD', pairedAt: 1, lastSeenAt: 2 }

describe('что удалённый доступ хранит на диске', () => {
  it('негодный файл - выключенный доступ без устройств, а не падение', () => {
    expect(parseStoredRemote(null)).toMatchObject({ enabled: false, devices: [], agentId: '' })
    expect(
      parseStoredRemote({ enabled: 'yes', devices: [{ id: '../x' }], agentId: 'short' }),
    ).toMatchObject({
      enabled: false,
      devices: [],
      agentId: '',
    })
  })

  it('отзыв убирает устройство и секрет и ставит надгробие; надгробий - не больше потолка', () => {
    const paired = withDevice(parseStoredRemote({}), device, 'sealed')
    const revoked = withRevoked(paired, ID)

    expect(revoked.devices).toEqual([])
    expect(revoked.secrets).toEqual({})
    expect(revoked.revoked).toEqual([ID])

    let many = revoked

    for (let index = 0; index < REVOKED_REMEMBERED + 5; index += 1) {
      many = withRevoked(many, `${String(index).padStart(2, '0')}${'B'.repeat(20)}`)
    }

    expect(many.revoked).toHaveLength(REVOKED_REMEMBERED)
  })

  it('релей - только wss://, ws:// - только localhost', () => {
    expect(isSecureRelay('wss://relay.mzpizote.com')).toBe(true)
    expect(isSecureRelay('ws://localhost:8080')).toBe(true)
    expect(isSecureRelay('ws://localhost.example.com')).toBe(false)
    expect(isSecureRelay('https://relay.example')).toBe(false)
    expect(isSecureRelay('nonsense')).toBe(false)
  })
})

describe('ключи - только через хранилище', () => {
  const written: StoredRemote[] = []
  const file = {
    read: () => Promise.resolve(null),
    write: (value: StoredRemote) => {
      written.push(value)

      return Promise.resolve()
    },
  } as unknown as JsonFile<StoredRemote>

  it('ключ IDE и секрет пары лежат запечатанными, а без хранилища - только в памяти', async () => {
    const vault = {
      available: () => true,
      seal: (plain: Buffer) => `sealed:${plain.toString('hex')}`,
      open: () => null,
    }
    const store = await RemoteStore.load(file, vault)

    store.identity()
    store.remember(device, Buffer.from('secret'))
    await store.flush()

    const saved = written.at(-1)!

    expect(saved.identity.startsWith('sealed:')).toBe(true)
    expect(saved.secrets[ID]).toBe(`sealed:${Buffer.from('secret').toString('hex')}`)

    const bare = await RemoteStore.load(file, {
      available: () => false,
      seal: () => '',
      open: () => null,
    })

    bare.remember(device, Buffer.from('secret'))
    await bare.flush()

    expect(written.at(-1)!.secrets[ID]).toBe('')
    expect(bare.deviceSecret(ID)?.toString()).toBe('secret')
    expect(bare.keysKept).toBe(false)
  })
})
