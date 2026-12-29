import { it, expect, describe } from 'vitest'

import type { Channel, ChannelClose } from '../wire/channels'
import { newShareKey } from '../wire/share-key'
import type { ShareRefusal } from '../wire/share-proof'
import { addressOf, generateKeyPair } from '../../remote/wire/crypto'
import type { Envelope } from '../../remote/wire/frame'
import { parseFrame, encodeAddress } from '../../remote/wire/frame'
import type { GuestLinkState } from './guest-link'
import { GuestLink } from './guest-link'
import { HostLink } from './host-link'
import { GONE_MS, SILENCE_MS } from './share-line.constants'

const MAX = 256 * 1024

/** Хозяин, его ключ и гости на релее в памяти: кадры ждут в очереди, relay.up - есть ли линия. */
const world = () => {
  let clock = 1_000_000
  const now = () => clock
  const hostAddress = addressOf(generateKeyPair().publicKey)
  const hostIdentity = generateKeyPair()
  const key = newShareKey('codex', encodeAddress(hostAddress))
  const relay = { up: true, frames: [] as Envelope[], seen: [] as Buffer[] }
  const post = (frame: Buffer) => {
    if (!relay.up) return false

    relay.seen.push(frame)
    relay.frames.push(parseFrame(frame, MAX))

    return true
  }
  const book = { refusal: null as ShareRefusal | null, bound: '' }
  const opened: { channel: Channel; request: unknown; got: string[]; closed: ChannelClose[] }[] = []
  const newHost = () =>
    new HostLink({
      address: hostAddress,
      identity: hostIdentity,
      self: { label: 'Host Mac', app: '1.0.0' },
      post,
      now,
      book: {
        secretOf: (id) => (id === key.id ? key.secret : null),
        admit: (_id, guest) => {
          if (book.refusal) return book.refusal
          if (book.bound && book.bound !== guest) return 'taken'

          book.bound = guest

          return null
        },
      },
      onOpen: (_keyId, channel, request) => {
        const seen = { channel, request, got: [] as string[], closed: [] as ChannelClose[] }

        opened.push(seen)
        channel.listen({
          onData: (bytes) => void seen.got.push(bytes.toString()),
          onClose: (close) => void seen.closed.push(close),
        })
      },
      onGuest: () => undefined,
      statusOf: () => 'open',
    })
  const sides = { host: newHost(), guests: [] as { address: Buffer; link: GuestLink }[] }
  const newGuest = (secret = key.secret) => {
    const address = addressOf(generateKeyPair().publicKey)
    const states: GuestLinkState[] = []
    const link = new GuestLink({
      key: { ...key, secret },
      address,
      identity: generateKeyPair(),
      self: { label: 'Guest PC', app: '1.0.0' },
      post,
      now,
      onOpen: () => undefined,
      onState: (state) => void states.push(state),
    })

    sides.guests.push({ address, link })

    return { link, states }
  }
  const settle = async () => {
    for (let turn = 0; turn < 4; turn += 1) {
      for (let next = relay.frames.shift(); next; next = relay.frames.shift()) {
        const { to } = next

        if (to.equals(hostAddress)) sides.host.receive(next)
        else
          for (const guest of sides.guests) if (to.equals(guest.address)) guest.link.receive(next)
      }

      // Пачка записей каналов уходит по своему таймеру.
      await new Promise((resolve) => setTimeout(resolve, 30))
    }
  }
  const pass = async (ms: number) => {
    clock += ms
    sides.host.tick()
    for (const guest of sides.guests) guest.link.tick()
    await settle()
  }

  return { key, relay, book, opened, sides, newHost, newGuest, settle, pass }
}

const online = async () => {
  const all = world()
  const guest = all.newGuest()

  guest.link.call()
  await all.settle()

  const channel = guest.link.open({ kind: 'process' })
  const closed: ChannelClose[] = []

  channel?.listen({ onData: () => undefined, onClose: (close) => void closed.push(close) })
  await all.settle()

  return { ...all, guest, channel, closed }
}

describe('связь хозяина и гостя', () => {
  it('гость входит по ключу и открывает канал', async () => {
    const { guest, channel, opened, settle } = await online()

    channel?.write(Buffer.from('hello'))
    await settle()

    expect(guest.link.state).toEqual({
      kind: 'online',
      host: { label: 'Host Mac', app: '1.0.0' },
      status: 'open',
    })
    expect(opened[0]).toMatchObject({ request: { kind: 'process' }, got: ['hello'] })
  })

  it('обрыв линии канал не рвёт: сказанное без связи доходит после', async () => {
    const { relay, sides, guest, channel, opened, settle } = await online()

    relay.up = false
    sides.host.relayDown()
    guest.link.relayDown()
    channel?.write(Buffer.from('while offline'))
    await settle()
    relay.up = true
    guest.link.call()
    await settle()

    expect(opened).toHaveLength(1)
    expect(opened[0]?.got).toEqual(['while offline'])
    expect(opened[0]?.closed).toEqual([])
  })

  it('отзыв закрывает каналы сразу, и гость узнаёт причину', async () => {
    const { sides, book, key, guest, opened, closed, settle } = await online()

    book.refusal = 'revoked'
    sides.host.dismiss(key.id, 'revoked')
    expect(opened[0]?.closed).toEqual([{ reason: 'revoked', code: null }])
    await settle()

    expect(closed[0]?.reason).toBe('revoked')
    expect(guest.link.state).toEqual({ kind: 'refused', reason: 'revoked' })
    expect(guest.link.open({})).toBeNull()

    guest.link.retry()
    await settle()
    expect(guest.link.state).toEqual({ kind: 'refused', reason: 'revoked' })
  })

  it('с того же ключа второй компьютер не войдёт', async () => {
    const { newGuest, guest, settle } = await online()
    const second = newGuest()

    second.link.call()
    await settle()

    expect(second.link.state).toEqual({ kind: 'refused', reason: 'taken' })
    expect(guest.link.state.kind).toBe('online')
  })

  it('без секрета ключа хозяин не отвечает вовсе', async () => {
    const { newGuest, settle, relay, pass } = world()
    const stranger = newGuest(Buffer.alloc(32, 9))

    stranger.link.call()
    await settle()
    expect(relay.seen).toHaveLength(1)

    await pass(5_000)
    await pass(10_000)
    expect(stranger.link.state.kind).toBe('away')
  })

  it('перезапуск хозяина закрывает прежние каналы, и связь начинается заново', async () => {
    const { sides, newHost, guest, closed, opened, pass, settle } = await online()

    sides.host = newHost()
    await pass(SILENCE_MS + 1)
    await settle()

    expect(closed).toEqual([{ reason: 'peer-restarted', code: null }])
    expect(guest.link.state.kind).toBe('online')

    guest.link.open({ kind: 'second' })
    await settle()
    expect(opened.at(-1)?.request).toEqual({ kind: 'second' })
  })

  it('записанные релеем кадры, присланные ещё раз, ничего не меняют', async () => {
    const { sides, relay, channel, opened, settle } = await online()

    channel?.write(Buffer.from('once'))
    await settle()
    for (const frame of [...relay.seen]) sides.host.receive(parseFrame(frame, MAX))
    channel?.write(Buffer.from('twice'))
    await settle()

    expect(opened).toHaveLength(1)
    expect(opened[0]?.got).toEqual(['once', 'twice'])
  })

  it('пропавший насовсем гость отпускает процессы хозяина', async () => {
    const { sides, relay, opened, pass } = await online()

    sides.guests.length = 0
    relay.frames.length = 0
    await pass(SILENCE_MS + 1)
    expect(opened[0]?.closed).toEqual([])
    await pass(GONE_MS)

    expect(opened[0]?.closed).toEqual([{ reason: 'guest-gone', code: null }])
  })
})
