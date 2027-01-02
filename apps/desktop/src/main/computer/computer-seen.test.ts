import { it, vi, expect, describe } from 'vitest'

import type { Display } from './computer-geometry'
import {
  ageOf,
  glance,
  outdated,
  changedSince,
  isActedSince,
  isTouchedSince,
} from './computer-seen'
import type { Seen } from './computer-seen'
import type { SceneWindow } from './screen-scene'

const DISPLAY: Display = {
  id: 1,
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  scaleFactor: 1,
  isMain: true,
}

const window = (id: number, x: number, y: number, isOrdinary = true): SceneWindow => ({
  id,
  isOrdinary,
  bounds: { x, y, width: 400, height: 300 },
})

const DOCK: SceneWindow = { id: 9, isOrdinary: false, bounds: DISPLAY.bounds }

/** Снимок: Dock сверху, браузер под ним в (0, 0), чат - в (1000, 0). */
const seen = (over: Partial<Seen> = {}): Seen => ({
  frame: { display: DISPLAY, width: 1920, height: 1080 },
  at: 1_000_000,
  pauses: 0,
  letGos: 0,
  inputAt: 5000,
  scene: [DOCK, window(1, 0, 0), window(2, 1000, 0)],
  ...over,
})

const DESK = { pauses: 0, letGos: 0 }

describe('is the latest screenshot still true before an action', () => {
  it('passes a fresh screenshot of the same display', () => {
    expect(outdated(seen(), DESK, DISPLAY, 1_005_000)).toBeNull()
  })

  it('refuses without a screenshot, after a pause, after a break and on another display', () => {
    expect(outdated(undefined, DESK, DISPLAY, 0)).toMatch(/no screenshot/)
    expect(outdated(seen(), { ...DESK, pauses: 1 }, DISPLAY, 0)).toMatch(/paused you/)
    expect(outdated(seen(), DESK, { ...DISPLAY, scaleFactor: 2 }, 0)).toMatch(/displays changed/)
    expect(outdated(seen(), DESK, undefined, 0)).toMatch(/displays changed/)
  })

  it('after a break says how old the screenshot is', () => {
    const reason = outdated(seen(), { ...DESK, letGos: 1 }, DISPLAY, 1_000_000 + 4 * 60_000)

    expect(reason).toBe(
      'Your latest screenshot is 4 min old and from before a break: you stopped using the ' +
        'computer, and the user may have used it since.',
    )
  })

  it('names the age in seconds, minutes and hours', () => {
    expect(ageOf(12_400)).toBe('12 s')
    expect(ageOf(5 * 60_000)).toBe('5 min')
    expect(ageOf(3 * 3_600_000)).toBe('3 h')
    expect(ageOf(-5)).toBe('0 s')
  })
})

describe('what changed on the screen since the screenshot', () => {
  const now = (over: Partial<ReturnType<typeof glance>> = {}) => ({
    inputAt: 5000,
    scene: [DOCK, window(1, 0, 0), window(2, 1000, 0)],
    ...over,
  })

  it('nothing - the action goes', () => {
    expect(changedSince(seen(), now(), [{ x: 100, y: 100 }])).toBeNull()
    expect(changedSince(seen(), now(), [])).toBeNull()
  })

  it('the user touched the mouse or keyboard after the screenshot', () => {
    expect(changedSince(seen(), now({ inputAt: 7400 }), [{ x: 100, y: 100 }])).toMatch(
      /agreed to this work, so go on with it/,
    )
    // Те же «сколько назад», прочитанные дважды, расходятся на миллисекунды - это не ввод.
    expect(changedSince(seen(), now({ inputAt: 5020 }), [])).toBeNull()
  })

  // ADR 0138: водить мышью, пока слушаешь показ, - не повод отказывать в действии.
  it('lets the action go when the user only moved the mouse, where the system tells moves apart', () => {
    const before = seen({ actedAt: 1000 })

    expect(
      changedSince(before, now({ inputAt: 7400, actedAt: 1000 }), [{ x: 100, y: 100 }]),
    ).toBeNull()
    expect(
      changedSince(before, now({ inputAt: 7400, actedAt: 7400 }), [{ x: 100, y: 100 }]),
    ).toMatch(/agreed to this work, so go on with it/)
  })

  it('a window opened over the point - but not one opened elsewhere', () => {
    const opened = now({ scene: [DOCK, window(3, 50, 50), window(1, 0, 0), window(2, 1000, 0)] })

    expect(changedSince(seen(), opened, [{ x: 100, y: 100 }])).toMatch(/windows where you aimed/)
    expect(changedSince(seen(), opened, [{ x: 1200, y: 100 }])).toBeNull()
  })

  it('the window at the point moved, or another one came to the front there', () => {
    const moved = now({ scene: [DOCK, window(1, 40, 0), window(2, 1000, 0)] })
    const front = now({ scene: [DOCK, window(2, 0, 0), window(1, 0, 0)] })

    expect(changedSince(seen(), moved, [{ x: 100, y: 100 }])).toMatch(/windows where you aimed/)
    expect(changedSince(seen(), front, [{ x: 100, y: 100 }])).toMatch(/windows where you aimed/)
  })

  it('a drag checks both ends', () => {
    const opened = now({ scene: [DOCK, window(3, 1000, 0), window(1, 0, 0), window(2, 1000, 0)] })

    expect(
      changedSince(seen(), opened, [
        { x: 100, y: 100 },
        { x: 1100, y: 100 },
      ]),
    ).toMatch(/windows where you aimed/)
  })

  it('keys: another window came to the front', () => {
    const front = now({ scene: [DOCK, window(2, 1000, 0), window(1, 0, 0)] })

    expect(changedSince(seen(), front, [])).toBe(
      'Another window came to the front after your latest screenshot, and the keys would go there.',
    )
  })

  it('keys: system windows that never take keys come and go without a refusal', () => {
    // Значок записи экрана (новые окна после каждого снимка) и курсор оконного сервера мака.
    const badge = (id: number): SceneWindow => ({
      id,
      isOrdinary: false,
      isKeyless: true,
      bounds: { x: 1896, y: 1, width: 28, height: 28 },
    })
    const after = now({ scene: [badge(41), badge(40), DOCK, window(1, 0, 0), window(2, 1000, 0)] })

    expect(changedSince(seen({ scene: [badge(31), DOCK, window(1, 0, 0)] }), after, [])).toBeNull()
    // Клик по месту значка его по-прежнему видит: нажатие ушло бы в него.
    expect(changedSince(seen(), after, [{ x: 1900, y: 10 }])).toMatch(/windows where you aimed/)
    // Окно, которое клавиатуру берёт, - отказ, как раньше.
    expect(
      changedSince(seen(), now({ scene: [badge(41), window(2, 1000, 0), window(1, 0, 0)] }), []),
    ).toMatch(/the keys would go there/)
  })

  it('what the witness could not tell is not checked', () => {
    const opened = now({ inputAt: null, scene: null })

    expect(changedSince(seen({ inputAt: null }), now({ inputAt: 9000 }), [])).toBeNull()
    expect(changedSince(seen(), opened, [{ x: 100, y: 100 }])).toBeNull()
    expect(changedSince(seen({ scene: null }), now(), [])).toBeNull()
  })
})

describe('glance at the screen', () => {
  it('свой клик, который macOS записала уже после быстрого снимка, - не ввод человека', () => {
    // Снимок в 10 000; рука нажала в 9 600, macOS записала нажатие позже снимка и датировала 9 500.
    const seen = { inputAt: 5000, actedAt: 5000, scene: null, lookedAt: 10_000 }
    const own = { inputAt: 9500, actedAt: 9500, scene: null, lookedAt: 12_000 }
    // Человек нажал через полсекунды после снимка.
    const person = { inputAt: 10_500, actedAt: 10_500, scene: null, lookedAt: 12_000 }

    expect(isActedSince(seen, own)).toBe(false)
    expect(isTouchedSince(seen, own)).toBe(false)
    expect(isActedSince(seen, person)).toBe(true)
    expect(isTouchedSince(seen, person)).toBe(true)
  })

  it('turns "how long ago" into the time of the last input', () => {
    const scene = [window(1, 0, 0)]

    expect(glance({ scene: () => scene, idleMs: () => 1500 }, 10_000)).toEqual({
      inputAt: 8500,
      scene,
      lookedAt: 10_000,
    })
  })

  it('a failing witness does not stop the work: that part is just unknown', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    expect(
      glance(
        {
          scene: () => {
            throw new Error('koffi failed')
          },
          idleMs: () => null,
        },
        10_000,
      ),
    ).toEqual({ inputAt: null, scene: null, lookedAt: 10_000 })
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })
})
