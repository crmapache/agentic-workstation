import { createHash } from 'node:crypto'

import { it, expect, describe } from 'vitest'

import {
  agree,
  addressOf,
  exportPublic,
  deriveSession,
  generateKeyPair,
} from '../../remote/wire/crypto'
import { parseFrame, encodeAddress } from '../../remote/wire/frame'
import type { ChannelClose } from './channels'
import { Channels, BATCH_BYTES } from './channels'
import { SealedLine } from './sealed-line'
import { newShareKey, parseShareKey, formatShareKey, SHARE_KEY_PREFIX } from './share-key'
import { helloProof, refusedProof, welcomeProof } from './share-proof'

const address = () => addressOf(generateKeyPair().publicKey)

describe('ключ', () => {
  it('переживает мессенджер с переносами строк', () => {
    const key = newShareKey('codex', encodeAddress(address()))
    const text = formatShareKey(key)

    expect(parseShareKey(` ${text.slice(0, 40)}\n${text.slice(40)} `)).toEqual(key)
  })

  it('обрезанный, испорченный, чужой и от новой версии - разные ответы', () => {
    const text = formatShareKey(newShareKey('codex', encodeAddress(address())))
    const swapped = text.at(20) === 'A' ? 'B' : 'A'

    expect(parseShareKey(text.slice(0, -5))).toBe('broken')
    expect(parseShareKey(`${text.slice(0, 20)}${swapped}${text.slice(21)}`)).toBe('broken')
    expect(parseShareKey('sk-ant-something')).toBe('not-a-key')
    expect(parseShareKey(`${SHARE_KEY_PREFIX}broken`)).toBe('broken')

    const body = Buffer.from([9, 1, 2])
    const check = createHash('sha256').update(body).digest().subarray(0, 4)
    const future = Buffer.concat([body, check]).toString('base64url')

    expect(parseShareKey(`${SHARE_KEY_PREFIX}${future}`)).toBe('newer')
  })
})

describe('доказательства', () => {
  const secret = Buffer.alloc(32, 7)
  const guest = { keyId: 'k', host: 'h', guest: 'g', staticPub: 's', ephemeralPub: 'e' }

  it('меняются от любого поля и от секрета', () => {
    const proof = helloProof(secret, guest)

    for (const field of Object.keys(guest)) {
      expect(helloProof(secret, { ...guest, [field]: 'x' })).not.toEqual(proof)
    }

    expect(helloProof(Buffer.alloc(32, 8), guest)).not.toEqual(proof)
  })

  it('ответ и отказ привязаны к одноразовому ключу гостя', () => {
    const parties = { keyId: 'k', host: 'h', guest: 'g', guestEphemeralPub: 'one' }

    expect(welcomeProof(secret, guest, 'one')).not.toEqual(welcomeProof(secret, guest, 'two'))
    expect(refusedProof(secret, parties, 'revoked')).not.toEqual(
      refusedProof(secret, { ...parties, guestEphemeralPub: 'two' }, 'revoked'),
    )
    expect(refusedProof(secret, parties, 'revoked')).not.toEqual(
      refusedProof(secret, parties, 'expired'),
    )
  })
})

const lines = () => {
  const [hostStatic, hostEphemeral, guestStatic, guestEphemeral] = [
    generateKeyPair(),
    generateKeyPair(),
    generateKeyPair(),
    generateKeyPair(),
  ]
  const [hostAt, guestAt] = [address(), address()]
  const common = {
    qrSecret: Buffer.alloc(32, 1),
    agentId: encodeAddress(hostAt),
    deviceId: encodeAddress(guestAt),
    agentEphemeralPub: exportPublic(hostEphemeral.publicKey),
    deviceEphemeralPub: exportPublic(guestEphemeral.publicKey),
  }
  const hostKeys = deriveSession({
    ...common,
    staticSecret: agree(hostStatic.privateKey, guestStatic.publicKey),
    ephemeralSecret: agree(hostEphemeral.privateKey, guestEphemeral.publicKey),
  })
  const guestKeys = deriveSession({
    ...common,
    staticSecret: agree(guestStatic.privateKey, hostStatic.publicKey),
    ephemeralSecret: agree(guestEphemeral.privateKey, hostEphemeral.publicKey),
  })

  return {
    host: new SealedLine('host', hostKeys, hostAt, guestAt),
    guest: new SealedLine('guest', guestKeys, guestAt, hostAt),
  }
}

describe('SealedLine', () => {
  it('стороны читают друг друга, повтор и правка в пути - нет', () => {
    const { host, guest } = lines()
    const frame = parseFrame(host.seal(Buffer.from('to guest')), 1024)

    expect(guest.open(frame)?.toString()).toBe('to guest')
    expect(guest.open(frame)).toBeNull()
    expect(host.open(parseFrame(guest.seal(Buffer.from('back')), 1024))?.toString()).toBe('back')

    const next = parseFrame(host.seal(Buffer.from('next')), 1024)

    next.body[0] = (next.body[0] ?? 0) ^ 1
    expect(guest.open(next)).toBeNull()
    // Свой же кадр, отражённый релеем обратно, тоже не читается.
    expect(host.open(parseFrame(host.seal(Buffer.from('mirror')), 1024))).toBeNull()
  })
})

const wired = () => {
  const opened: { request: unknown; got: string[]; ended: boolean; closed: ChannelClose[] }[] = []
  const bodies: number[] = []
  const guest: Channels = new Channels({
    side: 'guest',
    send: (body) => {
      bodies.push(body.length)
      host.receive(body)
    },
    onOpen: () => undefined,
  })
  const host: Channels = new Channels({
    side: 'host',
    send: (body) => guest.receive(body),
    onOpen: (channel, request) => {
      const seen = { request, got: [] as string[], ended: false, closed: [] as ChannelClose[] }

      opened.push(seen)
      channel.listen({
        onData: (bytes) => {
          seen.got.push(bytes.toString())
          channel.write(Buffer.from(`echo ${bytes.length}`))
        },
        onEnd: () => void (seen.ended = true),
        onClose: (close) => void seen.closed.push(close),
      })
    },
  })

  return { guest, host, opened, bodies }
}

describe('Channels', () => {
  it('ведёт канал: открыть, байты в обе стороны, конец, закрытие с причиной', () => {
    const { guest, host, opened } = wired()
    const channel = guest.open({ kind: 'process' })
    const back: string[] = []
    const closed: ChannelClose[] = []

    // Слушатель встал позже ответа: пришедшее раньше не теряется.
    channel?.write(Buffer.from('hello'))
    channel?.end()
    guest.flush()
    host.flush()
    channel?.listen({
      onData: (bytes) => void back.push(bytes.toString()),
      onClose: (close) => void closed.push(close),
    })
    host.dispose({ reason: 'revoked', code: null })
    channel?.close({ reason: 'done', code: 0 })

    expect(opened[0]).toMatchObject({ request: { kind: 'process' }, got: ['hello'], ended: true })
    expect(opened[0]?.closed).toEqual([{ reason: 'revoked', code: null }])
    expect(back).toEqual(['echo 5'])
    expect(closed).toEqual([{ reason: 'done', code: 0 }])
  })

  it('мелкие записи - одной пачкой, большая - кусками не больше кадра', () => {
    const { guest, opened, bodies } = wired()
    const channel = guest.open({})

    for (let index = 0; index < 50; index += 1) channel?.write(Buffer.from('x'))
    guest.flush()
    expect(bodies).toHaveLength(1)

    channel?.write(Buffer.alloc(BATCH_BYTES * 2 + 10, 97))
    guest.flush()

    expect(Math.max(...bodies)).toBeLessThanOrEqual(BATCH_BYTES)
    expect(opened[0]?.got.join('')).toHaveLength(50 + BATCH_BYTES * 2 + 10)
  })

  it('большая просьба (харнес гостя) доходит целиком, кусками не больше кадра', () => {
    const { guest, opened, bodies } = wired()
    const skills = Array.from({ length: 40 }, (_, index) => ({
      name: `s${index}`,
      text: 'ж'.repeat(20_000),
    }))

    expect(guest.open({ kind: 'process', skills })).not.toBeNull()
    guest.flush()

    expect(opened[0]?.request).toEqual({ kind: 'process', skills })
    expect(Math.max(...bodies)).toBeLessThanOrEqual(BATCH_BYTES)
    expect(guest.open({ text: 'x'.repeat(17 * 1024 * 1024) })).toBeNull()
  })

  it('чужой номер канала и обрезанная запись - ошибка связи', () => {
    const { host } = wired()
    const evil = Buffer.from([1, 0, 0, 0, 2, 0, 0, 0, 2, 123, 125])

    expect(() => host.receive(evil)).toThrow('not theirs')
    expect(() => host.receive(evil.subarray(0, 5))).toThrow('cut')
  })
})
