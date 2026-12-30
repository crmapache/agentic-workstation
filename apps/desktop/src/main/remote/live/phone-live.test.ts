import { it, expect, describe } from 'vitest'

import { unpackPicture } from '@agentic-workstation/live-view/picture-bytes'
import type { LiveMessage } from '@agentic-workstation/remote-protocol/agent-messages'
import { decodePictureFrame } from '@agentic-workstation/remote-protocol/picture-frame'

import type { LiveWatcher } from '../../live-view/live-view.types'
import { PhoneLiveDesk } from './phone-live'

const WATCH = { p: 1, k: 'live', act: 'watch', conversationId: 'c1', pictures: true } as const

const setup = () => {
  let now = 1_000
  let isAwake = true
  const watchers: LiveWatcher[] = []
  const words: LiveMessage[] = []
  const frames: { n: number; mark: number | undefined; x: number | undefined }[] = []
  const timers: { run: () => void; ms: number }[] = []
  const desk = new PhoneLiveDesk({
    live: {
      watch: (_id, watcher) => {
        watchers.push(watcher)

        return () => {
          watchers.splice(watchers.indexOf(watcher), 1)
        }
      },
    },
    shrink: (jpeg) => jpeg,
    canWatch: (id) => id !== 'closed',
    awake: () => isAwake,
    send: (_device, message) => words.push(message),
    stream: (_device, body) => {
      const frame = decodePictureFrame(body)
      const picture = frame && unpackPicture(frame.picture)

      frames.push({ n: frame?.n ?? 0, mark: picture?.jpeg?.[0], x: picture?.pointer?.x })

      return true
    },
    redact: (text) => text.replace('/Users/max', '~'),
    now: () => now,
    timer: (run, ms) => {
      const entry = { run, ms }

      timers.push(entry)

      return () => {
        if (timers.includes(entry)) timers.splice(timers.indexOf(entry), 1)
      }
    },
  })

  return {
    desk,
    watchers,
    words,
    frames,
    sleep: () => {
      isAwake = false
    },
    shoot: (mark: number | null, x?: number) =>
      watchers.at(-1)?.picture({
        jpeg: mark === null ? null : new Uint8Array([mark]),
        pointer: x === undefined ? null : { x, y: 0, presses: 0 },
      }),
    pass: (ms: number) => {
      now += ms
      for (const { run } of timers.splice(0)) run()
    },
  }
}

describe('живая картинка телефону', () => {
  it('подпись - словом с метками папок, кадр - телом; закрытый проект - ничего', () => {
    const { desk, watchers, words, frames, shoot } = setup()

    desk.message('phone', { ...WATCH, conversationId: 'closed' })
    expect(watchers).toEqual([])

    desk.message('phone', WATCH)
    watchers[0]?.view({ source: 'browser', state: 'live', title: '/Users/max/a.html', host: '' })
    shoot(1)

    expect(words).toMatchObject([{ k: 'live', conversationId: 'c1', view: { title: '~/a.html' } }])
    expect(frames).toMatchObject([{ n: 1, mark: 1 }])
  })

  it('дальше двух непоказанных не уходит, а ждёт самый свежий', () => {
    const { desk, frames, shoot, pass } = setup()

    desk.message('phone', WATCH)
    shoot(1)
    pass(200)
    shoot(2)
    pass(200)
    shoot(3)
    shoot(4)
    // Стрелка сдвинулась, пока ждали: картинка под ней - последняя.
    shoot(null, 0.5)
    expect(frames.map(({ mark }) => mark)).toEqual([1, 2])

    desk.message('phone', { p: 1, k: 'live', act: 'seen', n: 1 })
    pass(200)
    expect(frames.at(-1)).toMatchObject({ n: 3, mark: 4 })
    expect(frames.at(-1)?.x).toBeCloseTo(0.5, 3)
  })

  it('ответы потерялись - через несколько секунд кадр уходит снова', () => {
    const { desk, frames, shoot, pass } = setup()

    desk.message('phone', WATCH)
    for (const mark of [1, 2, 3]) {
      shoot(mark)
      pass(200)
    }
    expect(frames).toHaveLength(2)
    pass(4_000)
    expect(frames.at(-1)?.mark).toBe(3)
  })

  it('показывать нечего - телефону сказано и это', () => {
    const { desk, words, pass } = setup()

    desk.message('phone', WATCH)
    expect(words).toEqual([])
    pass(1_000)
    expect(words).toMatchObject([{ view: null }])
  })

  it('свёрнутое окошко кадров не шлёт; телефон замолчал - смотреть перестаём', () => {
    const { desk, watchers, frames, shoot, sleep } = setup()

    desk.message('phone', { ...WATCH, pictures: false })
    shoot(1)
    expect(frames).toEqual([])

    sleep()
    desk.sweep()
    expect(watchers).toEqual([])
  })
})
