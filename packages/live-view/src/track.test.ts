import { it, expect, describe } from 'vitest'

import { jpegWidth } from './jpeg-width'
import { Playback } from './playback'
import type { PlaybackState } from './playback'
import { encodeRow, segmentAt, decodeRows } from './track'
import { SEGMENT_MS, TrackWriter, LONGEST_PAUSE_MS } from './track-writer'
import type { LiveCaption, LivePicture } from './view'

const PAGE: LiveCaption = { source: 'browser', title: 'Билеты', host: 'renfe.com' }
const SCREEN: LiveCaption = { source: 'computer', title: '', host: '' }
const shot = (mark: number): LivePicture => ({ jpeg: new Uint8Array([mark, mark]), pointer: null })

const recorded = () => {
  const chunks: Uint8Array[] = []
  const writer = new TrackWriter((bytes) => chunks.push(bytes))

  return {
    writer,
    file: () => {
      const all = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
      let offset = 0

      for (const chunk of chunks) {
        all.set(chunk, offset)
        offset += chunk.length
      }

      return all
    },
  }
}

describe('файл записи', () => {
  it('строка туда и обратно: кадр, стрелка, подпись; недописанный хвост отброшен', () => {
    const pointer = { x: 0.25, y: 0.5, presses: 3 }
    const rows = [
      encodeRow({ at: 0, caption: PAGE }),
      encodeRow({ at: 10, picture: shot(7) }),
      encodeRow({ at: 20, picture: { jpeg: null, pointer } }),
    ]
    const file = new Uint8Array(rows.flatMap((row) => [...row]))
    const [caption, picture, move] = decodeRows(file)

    expect(caption).toEqual({ at: 0, caption: PAGE })
    expect(picture).toEqual({ at: 10, picture: shot(7) })
    expect(move).toMatchObject({ at: 20, picture: { jpeg: null, pointer: { presses: 3 } } })
    expect((move as { picture: LivePicture }).picture.pointer?.x).toBeCloseTo(0.25, 4)
    expect(decodeRows(file.subarray(0, file.length - 1))).toHaveLength(2)
  })

  it('долгие паузы сжаты, отрезок начинается с подписи и полного кадра', () => {
    const { writer, file } = recorded()

    writer.captioned(PAGE)
    // Стрелка до первого кадра: показать её не на чем.
    writer.picture({ jpeg: null, pointer: { x: 0, y: 0, presses: 0 } }, 0)
    writer.picture(shot(1), 1000)
    writer.picture(shot(2), 1500)
    writer.picture(shot(3), 61_500)

    for (let index = 0; index < 6; index += 1)
      writer.picture(shot(10 + index), 62_500 + index * 1000)

    const map = writer.map()

    expect(map.durationMs).toBe(500 + LONGEST_PAUSE_MS + 6000)
    expect(map.segments[0]).toEqual([0, 0])
    expect(map.segments.map(([at]) => at)).toEqual([0, SEGMENT_MS, 2 * SEGMENT_MS])
    expect(map.bytes).toBe(file().length)

    const second = decodeRows(file().subarray(...map.segments.slice(1).map(([, offset]) => offset)))

    expect(second[0]).toMatchObject({ caption: PAGE })
    expect(second[1]).toHaveProperty('picture.jpeg')
    expect(segmentAt(map.segments, 0)).toBe(0)
    expect(segmentAt(map.segments, map.durationMs - 1)).toBe(1)
  })
})

const played = (read?: (from: number, to: number) => Promise<Uint8Array>) => {
  const { writer, file } = recorded()

  writer.captioned(PAGE)
  for (let index = 0; index < 10; index += 1) {
    if (index === 6) writer.captioned(SCREEN)
    writer.picture(shot(index), index * 1000)
  }

  const bytes = file()
  const reads: number[] = []
  const shown: (number | undefined)[] = []
  const captions: string[] = []
  const states: PlaybackState[] = []
  let now = 0
  let next: (() => void) | null = null
  const playback = new Playback(
    writer.map(),
    read ??
      ((from, to) => {
        reads.push(from)

        return Promise.resolve(bytes.subarray(from, to))
      }),
    {
      picture: ({ jpeg }) => shown.push(jpeg?.[0]),
      caption: ({ source }) => captions.push(source),
      changed: (state) => states.push(state),
    },
    {
      now: () => now,
      next: (run) => {
        next = run

        return () => {
          next = null
        }
      },
    },
  )
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

  return {
    playback,
    shown,
    captions,
    reads,
    state: () => states.at(-1),
    settle,
    pass: (ms: number) => {
      now += ms

      const run = next

      next = null
      run?.()
    },
  }
}

describe('проигрыватель', () => {
  it('идёт по часам, меняет подпись и встаёт в конце; снова - с начала', async () => {
    const { playback, shown, captions, state, settle, pass } = played()

    playback.play()
    await settle()
    pass(10)
    expect(shown).toEqual([0])

    for (let index = 0; index < 9; index += 1) {
      pass(1000)
      await settle()
    }
    expect(shown).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(captions.at(0)).toBe('browser')
    expect(captions.at(-1)).toBe('computer')
    expect(state()).toMatchObject({ at: 9000, isPlaying: false })

    playback.play()
    await settle()
    pass(10)
    expect(shown.at(-1)).toBe(0)
  })

  it('перемотка показывает один кадр этого места и читает только нужное', async () => {
    const { playback, shown, state, settle, reads } = played()

    playback.seek(8500)
    await settle()

    expect(shown).toEqual([8])
    expect(reads).not.toContain(0)
    expect(state()).toMatchObject({ at: 8500, isPlaying: false, isLoading: false })
  })

  it('вдвое быстрее - за секунду проходит две, кадры между ними не рисуются', async () => {
    const { playback, shown, state, settle, pass } = played()

    playback.setRate(2)
    playback.play()
    await settle()
    pass(10)
    for (let index = 0; index < 3; index += 1) {
      pass(1000)
      await settle()
    }

    expect(state()).toMatchObject({ at: 6020, isPlaying: true })
    expect(shown).toEqual([0, 2, 4, 6])

    // Скорость меняют на ходу: место то же, дальше - обычным темпом.
    playback.setRate(1)
    pass(1000)
    expect(state()).toMatchObject({ at: 7020 })
  })

  it('чем быстрее, тем дальше читает вперёд', () => {
    const { writer, file } = recorded()

    for (let index = 0; index < 60; index += 1) writer.picture(shot(index), index * 1000)

    const bytes = file()
    const reads: number[] = []
    const playback = new Playback(
      writer.map(),
      (from, to) => {
        reads.push(from)

        return Promise.resolve(bytes.subarray(from, to))
      },
      { picture: () => undefined, caption: () => undefined, changed: () => undefined },
      { now: () => 0, next: () => () => undefined },
    )

    playback.play()
    expect(reads).toHaveLength(4)
    playback.setRate(5)
    expect(reads).toHaveLength(9)
    playback.close()
  })

  it('шаг стрелкой - от нынешнего места и не дальше краёв; недавнее не перечитывает', async () => {
    const { playback, state, settle, reads } = played()

    playback.seek(8500)
    await settle()
    playback.skip(-5000)
    await settle()
    expect(state()).toMatchObject({ at: 3500, isLoading: false })

    const before = reads.length

    playback.skip(5000)
    await settle()
    expect(state()).toMatchObject({ at: 8500, isLoading: false })
    expect(reads).toHaveLength(before)

    playback.skip(10_000)
    expect(state()).toMatchObject({ at: 9000 })
    playback.skip(-10_000)
    expect(state()).toMatchObject({ at: 0 })
    await settle()
  })

  it('отрезок ещё едет - часы стоят', async () => {
    let give: (bytes: Uint8Array) => void = () => undefined
    const { playback, state, pass, settle } = played(
      () =>
        new Promise((resolve) => {
          give = resolve
        }),
    )

    playback.play()
    pass(3000)
    expect(state()).toMatchObject({ at: 0, isPlaying: true, isLoading: true })
    give(new Uint8Array())
    await settle()
  })

  it('файла больше нет - стоит и говорит об этом', async () => {
    const { playback, state, settle } = played(() => Promise.reject(new Error('gone')))

    playback.play()
    await settle()

    expect(state()).toMatchObject({ isPlaying: false, isFailed: true })
  })
})

describe('ширина JPEG', () => {
  it('из заголовка кадра; не JPEG - 0', () => {
    // Начало настоящего файла: SOI, APP0 на 4 байта и SOF0 с кадром 1120x700.
    const jpeg = [
      0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 17, 8, 0x02, 0xbc, 0x04, 0x60, 3,
    ]

    expect(jpegWidth(new Uint8Array(jpeg))).toBe(1120)
    expect(jpegWidth(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]))).toBe(0)
  })
})
