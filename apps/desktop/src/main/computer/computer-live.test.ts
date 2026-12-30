import { it, expect, describe } from 'vitest'

import type { LivePicture } from '@agentic-workstation/live-view/view'

import type { Display } from './computer-geometry'
import { POINTER_MS, OWN_GRAB_MS, ComputerLive } from './computer-live'
import type { ScreenImage } from './computer-live'

const SCREEN = {
  id: 1,
  bounds: { x: 0, y: 0, width: 1000, height: 500 },
  scaleFactor: 2,
  isMain: true,
} as Display
const OTHER = { ...SCREEN, id: 2 }

const image = (mark: number, width = 1400): ScreenImage => ({
  getSize: () => ({ width, height: width / 2 }),
  resize: (options) => image(mark, options.width),
  toBitmap: () => Buffer.from([mark, width % 251]),
  toJPEG: () => Buffer.from([mark]),
})

const setup = () => {
  let now = 0
  let holder: { key: string; isActing: boolean } | null = null
  let pointer: { at: { x: number; y: number }; presses: number } | null = null
  let grabs = 0
  const grabListeners = new Set<(display: Display, shot: ScreenImage) => void>()
  const timers: (() => void)[] = []
  const live = new ComputerLive(
    {
      holder: () => holder,
      pointer: () => pointer,
      display: () => SCREEN,
      grab: () => {
        grabs += 1

        return Promise.resolve()
      },
      onGrab: (listener) => {
        grabListeners.add(listener)

        return () => grabListeners.delete(listener)
      },
    },
    {
      now: () => now,
      timer: (run) => {
        timers.push(run)

        return () => {
          if (timers.includes(run)) timers.splice(timers.indexOf(run), 1)
        }
      },
    },
  )
  const pictures: LivePicture[] = []
  const heard: string[] = []

  live.onChange((id) => heard.push(id))

  return {
    live,
    pictures,
    heard,
    grabs: () => grabs,
    listening: () => grabListeners.size,
    open: () =>
      live.open('c1', { width: 960, gapMs: () => 100 }, (picture) => pictures.push(picture)),
    hold: (next: typeof holder) => {
      holder = next
      live.sync()
    },
    point: (next: typeof pointer) => {
      pointer = next
    },
    shoot: (mark: number, display = SCREEN) => {
      for (const listener of grabListeners) listener(display, image(mark))
    },
    beat: async (ms = POINTER_MS) => {
      now += ms
      timers.shift()?.()
      await Promise.resolve()
      await Promise.resolve()
    },
  }
}

describe('живая картинка экрана', () => {
  it('идёт, только пока рука действует: пауза и свободный экран - не снимаем', () => {
    const { live, open, hold, shoot, pictures, listening, heard } = setup()

    open()
    expect(listening()).toBe(0)

    hold({ key: 'c1', isActing: true })
    expect(live.look('c1')).toMatchObject({ isPaused: false })
    shoot(1)
    expect(pictures).toHaveLength(1)

    hold({ key: 'c1', isActing: false })
    expect(live.look('c1')).toMatchObject({ isPaused: true })
    expect(listening()).toBe(0)

    hold(null)
    expect(live.look('c1')).toBeNull()
    expect(heard).toEqual(['c1', 'c1', 'c1'])
  })

  it('чужой разговор и чужой дисплей - мимо', () => {
    const { open, hold, shoot, pictures, listening } = setup()

    open()
    hold({ key: 'c2', isActing: true })
    expect(listening()).toBe(0)

    hold({ key: 'c1', isActing: true })
    shoot(1, OTHER)
    expect(pictures).toEqual([])
  })

  it('экран не поменялся - кадра нет; поменялся слишком скоро - ждёт своего времени', async () => {
    const { open, hold, shoot, pictures, beat } = setup()

    open()
    hold({ key: 'c1', isActing: true })
    shoot(1)
    shoot(2)
    await beat()
    shoot(1)
    await beat()
    shoot(3)

    expect(pictures.map(({ jpeg }) => jpeg?.[0])).toEqual([1, 3])
  })

  it('стрелка едет и без нового кадра - долями экрана', async () => {
    const { open, hold, shoot, pictures, beat, point } = setup()

    open()
    hold({ key: 'c1', isActing: true })
    shoot(1)
    point({ at: { x: 250, y: 250 }, presses: 1 })
    await beat()
    await beat()

    expect(pictures.slice(1)).toEqual([{ jpeg: null, pointer: { x: 0.25, y: 0.5, presses: 1 } }])
  })

  it('рука снимает сама - свой снимок не нужен, замолчала - снимаем', async () => {
    const { open, hold, shoot, grabs, beat } = setup()

    open()
    hold({ key: 'c1', isActing: true })
    // Первый такт - сразу: рука могла ещё не снимать.
    expect(grabs()).toBe(1)
    await beat(0)
    shoot(1)
    await beat()
    expect(grabs()).toBe(1)
    await beat(OWN_GRAB_MS)
    expect(grabs()).toBe(2)
  })
})
