import { it, vi, expect, describe, afterEach } from 'vitest'

import type { Motion } from '../browser/human-motion'
import { ComputerHand } from './computer-hand'
import { withPointer, ComputerPointer } from './computer-pointer'
import { ComputerPointerWindow } from './computer-pointer-window'
import type { Point, InputDriver } from './computer.types'

const INT32_MAX = 2 ** 31 - 1

/**
 * Окно стрелки, которое принимает места, как BrowserWindow.setPosition в Electron 43 (проверено
 * на настоящем): только целые int32, а -0, дробь, NaN - отказ с той самой фразой про номер
 * аргумента. Пишет, куда его ставили.
 */
const windows = vi.hoisted(() => ({
  positions: [] as [number, number][],
  isVisible: false,
  refuse: false,
}))

vi.mock('./overlay-window', () => {
  const isInt32 = (value: number) =>
    Number.isInteger(value) && !Object.is(value, -0) && Math.abs(value) <= 2 ** 31 - 1

  return {
    withoutOverlay: (_window: unknown, _isInShots: boolean, shoot: () => unknown) => shoot(),
    showOverlay: (window: { showInactive: () => void }) => window.showInactive(),
    createOverlayWindow: () => ({
      setPosition: (x: number, y: number) => {
        if (windows.refuse) throw new Error('the system is out of windows')

        for (const [index, value] of [x, y].entries()) {
          if (!isInt32(value)) {
            throw new TypeError(
              `Error processing argument at index ${index}, conversion failure from `,
            )
          }
        }

        windows.positions.push([x, y])
      },
      isVisible: () => windows.isVisible,
      showInactive: () => {
        windows.isVisible = true
      },
      hide: () => {
        windows.isVisible = false
      },
      setIgnoreMouseEvents: () => undefined,
      on: () => undefined,
      destroy: () => undefined,
      webContents: { send: () => undefined },
    }),
  }
})

/** Мгновенное время с ровной случайностью: шаги идут все, паузы не ждут. */
const instant: Motion = { random: () => 0.5, now: () => 0, sleep: () => Promise.resolve() }

/**
 * Мак со своей стрелкой ИИ: курсор человека стоит, где он его оставил, путь руки - только
 * картинкой, курсор одалживается на миг нажатия.
 */
const macWithMouseAt = (at: Point): InputDriver => ({
  cursor: () => ({ ...at }),
  mouse: () => undefined,
  key: () => undefined,
  text: () => undefined,
  typing: { chunk: 20, holdMs: 0, gapMs: 8 },
  scroll: () => undefined,
  heldFlags: () => 0,
  isButtonHeld: () => false,
  aim: () => undefined,
  borrow: (work) => work(),
})

const pointerOver = (input: InputDriver) =>
  new ComputerPointer({
    cursor: () => input.cursor(),
    system: { hide: () => true, show: () => undefined },
    mark: new ComputerPointerWindow(undefined),
    isSeparate: true,
  })

const isWindowPlace = ([x, y]: [number, number]) =>
  [x, y].every((value) => Number.isInteger(value) && !Object.is(value, -0))

afterEach(() => {
  windows.positions = []
  windows.isVisible = false
  windows.refuse = false
  vi.restoreAllMocks()
})

describe('окно стрелки ИИ Computer Use', () => {
  it('встаёт там, где человек оставил мышь на полуточке у верха экрана, а клик доходит', async () => {
    // Retina даёт полуточки: 39.5 - половина окна стрелки (40) = -0.5, Math.round - это -0, и
    // Electron отказывал «Error processing argument at index 1» - и взятию компьютера, и клику.
    const input = macWithMouseAt({ x: 958.5, y: 39.5 })
    const pointer = pointerOver(input)

    expect(() => pointer.setActive(true)).not.toThrow()
    expect(windows.positions[0]).toEqual([919, 0])
    expect(Object.is(windows.positions[0]?.[1], 0)).toBe(true)
    expect(windows.isVisible).toBe(true)

    const hand = new ComputerHand(withPointer(input, pointer), instant)

    await hand.click(
      { x: 958, y: 59 },
      { x: 0, y: 0, width: 2560, height: 1440 },
      { button: 'left', count: 1, modifiers: [] },
      new AbortController().signal,
    )

    expect(windows.positions.length).toBeGreaterThan(3)
    expect(windows.positions.every(isWindowPlace)).toBe(true)
    expect(windows.positions.at(-1)).toEqual([918, 19])
  })

  it('ставится целыми точками на любом дисплее: дробь, минус ноль, отрицательные координаты', () => {
    const mark = new ComputerPointerWindow(undefined)
    const points: Point[] = [
      { x: 39.5, y: 39.75 },
      { x: 40, y: 40 },
      { x: -1511.5, y: -199.5 },
      { x: 1727.25, y: 1116.5 },
      { x: 1e12, y: -1e12 },
    ]

    mark.show({ x: 100, y: 100 })

    for (const at of points) mark.moveTo(at)

    expect(windows.positions).toEqual([
      [60, 60],
      [0, 0],
      [0, 0],
      [-1551, -239],
      [1687, 1077],
      [INT32_MAX, -INT32_MAX],
    ])
    expect(windows.positions.every(isWindowPlace)).toBe(true)
  })

  it('не встало окно - рука идёт дальше, а стрелка встаёт со следующим шагом', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const mark = new ComputerPointerWindow(undefined)

    windows.refuse = true
    expect(() => mark.show({ x: 300, y: 300 })).not.toThrow()
    expect(() => mark.moveTo({ x: 310, y: 300 })).not.toThrow()
    expect(windows.isVisible).toBe(false)
    // Одно предупреждение на сбой подряд, а не на каждый шаг руки.
    expect(warn).toHaveBeenCalledTimes(1)

    windows.refuse = false
    mark.moveTo({ x: 320, y: 300 })

    expect(windows.positions).toEqual([[280, 260]])
    expect(windows.isVisible).toBe(true)

    // Спрятанная стрелка шагом руки не возвращается.
    mark.hide()
    mark.moveTo({ x: 330, y: 300 })

    expect(windows.isVisible).toBe(false)
  })
})
