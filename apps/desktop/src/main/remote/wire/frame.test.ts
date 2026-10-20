import { it, expect, describe } from 'vitest'

import {
  buildFrame,
  FrameError,
  parseFrame,
  addressHint,
  FRAME_SEALED,
  HEADER_BYTES,
  decodeAddress,
  encodeAddress,
} from './frame'
import { ReplayWindow } from './replay-window'

const address = (fill: number) => new Uint8Array(16).fill(fill)

describe('конверт', () => {
  it('возвращается таким же, каким ушёл, а заголовок - ровно 42 байта', () => {
    const frame = buildFrame(FRAME_SEALED, address(1), address(2), 99n, Buffer.from('sealed'))
    const envelope = parseFrame(frame, 1024)

    expect(frame.length).toBe(HEADER_BYTES + 6)
    expect(envelope.type).toBe(FRAME_SEALED)
    expect([...envelope.to]).toEqual([...address(1)])
    expect([...envelope.from]).toEqual([...address(2)])
    expect(envelope.counter).toBe(99n)
    expect(envelope.body.toString()).toBe('sealed')
  })

  it('раскладка байт как у релея: версия, вид, кому, от кого, счётчик big-endian', () => {
    const frame = buildFrame(FRAME_SEALED, address(0xaa), address(0xbb), 0x0102n, new Uint8Array(0))

    expect(frame[0]).toBe(1)
    expect(frame[1]).toBe(1)
    expect(frame[2]).toBe(0xaa)
    expect(frame[18]).toBe(0xbb)
    expect([...frame.subarray(34, 42)]).toEqual([0, 0, 0, 0, 0, 0, 1, 2])
  })

  it('счётчик у верха диапазона выживает', () => {
    const top = 0x7fff_ffff_ffff_ffffn

    expect(
      parseFrame(buildFrame(FRAME_SEALED, address(1), address(2), top, new Uint8Array(0)), 64)
        .counter,
    ).toBe(top)
  })

  it('короткое, переросшее, чужая версия и чужой вид - отказ', () => {
    const frame = buildFrame(FRAME_SEALED, address(1), address(2), 1n, Buffer.alloc(10))

    expect(() => parseFrame(frame.subarray(0, 41), 1024)).toThrow(FrameError)
    expect(() => parseFrame(frame, 50)).toThrow(FrameError)
    expect(() => parseFrame(Buffer.concat([Buffer.from([2]), frame.subarray(1)]), 1024)).toThrow(
      FrameError,
    )
    expect(() => parseFrame(Buffer.concat([Buffer.from([1, 9]), frame.subarray(2)]), 1024)).toThrow(
      FrameError,
    )
  })

  it('адрес - 22 символа base64url и возвращается целым', () => {
    const text = encodeAddress(address(0xfb))

    expect(text).toHaveLength(22)
    expect([...decodeAddress(text)]).toEqual([...address(0xfb)])
    expect(() => decodeAddress('short')).toThrow(FrameError)
    expect(addressHint(address(0xab))).toBe('abababab')
  })
})

describe('окно повторов', () => {
  it('один номер принимается один раз, порядок может плыть внутри окна', () => {
    const window = new ReplayWindow()

    expect(window.accept(5n)).toBe(true)
    expect(window.accept(5n)).toBe(false)
    expect(window.accept(3n)).toBe(true)
    expect(window.accept(3n)).toBe(false)
    expect(window.accept(70n)).toBe(true)
    expect(window.accept(6n)).toBe(false)
    expect(window.accept(-1n)).toBe(false)
  })
})
