import { it, expect, describe } from 'vitest'

import type { StreamFrame, StreamFailure } from './reliable-stream'
import { RESEND_MS, ReliableStream } from './reliable-stream'

const bytes = (text: string) => new TextEncoder().encode(text)

/** Две стороны и линия между ними: кадры лежат в очереди, drop решает, какой пропадёт. */
const pair = (drop: (frame: StreamFrame) => boolean = () => false, windowBytes?: number) => {
  let clock = 0
  const line: { to: 'host' | 'guest'; frame: StreamFrame }[] = []
  const got = { host: [] as string[], guest: [] as string[] }
  const broken: StreamFailure[] = []
  const side = (me: 'host' | 'guest', other: 'host' | 'guest') =>
    new ReliableStream({
      transmit: (frame) => {
        if (!drop(frame)) line.push({ to: other, frame })

        return true
      },
      deliver: (body) => void got[me].push(new TextDecoder().decode(body)),
      onBroken: (failure) => void broken.push(failure),
      now: () => clock,
      ...(windowBytes !== undefined && { windowBytes }),
    })
  const host = side('host', 'guest')
  const guest = side('guest', 'host')
  const settle = () => {
    for (let next = line.shift(); next; next = line.shift()) {
      ;(next.to === 'host' ? host : guest).take(next.frame)
    }
  }
  const connect = () => {
    host.resume(guest.receivedSeq)
    guest.resume(host.receivedSeq)
    settle()
  }
  const beat = (ms: number) => {
    clock += ms
    host.tick()
    guest.tick()
    settle()
  }

  return { host, guest, got, broken, line, settle, connect, beat }
}

const words = (count: number) => Array.from({ length: count }, (_, index) => `line ${index}`)

describe('ReliableStream', () => {
  it('отдаёт строки по порядку в обе стороны', () => {
    const { host, guest, got, connect, settle } = pair()

    connect()
    for (const word of words(100)) host.send(bytes(word))
    guest.send(bytes('answer'))
    settle()

    expect(got.guest).toEqual(words(100))
    expect(got.host).toEqual(['answer'])
  })

  it('на линии, теряющей кадры, ничего не теряет и не повторяет', () => {
    let count = 0
    const { host, got, connect, settle, beat } = pair(() => {
      count += 1

      return count % 7 === 0
    })

    connect()
    for (const word of words(200)) host.send(bytes(word))
    settle()
    for (let turn = 0; turn < 60; turn += 1) beat(RESEND_MS)

    expect(got.guest).toEqual(words(200))
  })

  it('после обрыва продолжает с первого неподтверждённого', () => {
    const { host, guest, got, line, connect, settle } = pair()

    connect()
    host.send(bytes('one'))
    settle()
    host.send(bytes('two'))
    // Кадр ушёл в сокет, который уже умер, а строка сказана, пока линии нет.
    line.length = 0
    host.suspend()
    guest.suspend()
    host.send(bytes('three'))
    connect()

    expect(got.guest).toEqual(['one', 'two', 'three'])
  })

  it('потерянный последний кадр повторяет сам', () => {
    const { host, got, line, connect, beat } = pair()

    connect()
    host.send(bytes('last'))
    line.length = 0
    beat(RESEND_MS - 1)
    expect(got.guest).toEqual([])
    beat(1)

    expect(got.guest).toEqual(['last'])
  })

  it('не шлёт дальше окна, пока нет подтверждения', () => {
    const { host, got, line, connect, settle, beat } = pair(() => false, 10)

    connect()
    for (const word of ['12345', '67890', 'abcde']) host.send(bytes(word))
    expect(line).toHaveLength(2)
    settle()
    beat(1)

    expect(got.guest).toEqual(['12345', '67890', 'abcde'])
  })

  it('ломается, когда неподтверждённого слишком много', () => {
    const broken: StreamFailure[] = []
    const stream = new ReliableStream({
      transmit: () => true,
      deliver: () => undefined,
      onBroken: (failure) => void broken.push(failure),
      maxPendingBytes: 4,
    })

    expect(stream.send(bytes('1234'))).toBe(true)
    expect(stream.send(bytes('5'))).toBe(false)
    expect(stream.send(bytes('6'))).toBe(false)
    expect(broken).toEqual(['overflow'])
  })

  it('не верит подтверждению того, чего не слал', () => {
    const { host, broken, connect } = pair()

    connect()
    host.take({ kind: 'ack', seq: 5 })

    expect(broken).toEqual(['protocol'])
    expect(host.isBroken).toBe(true)
  })
})
