import { it, expect, describe } from 'vitest'

import { POINT_STEP } from './WalkthroughMarks.constants'
import {
  cutoutOf,
  nextPoints,
  smoothPath,
  steadyPoints,
  spotlightPath,
} from './WalkthroughMarks.utils'

const BOX = { x: 100, y: 200, width: 120, height: 30 }
const PAD = 10
const LIT = { box: BOX, pad: PAD }

describe('walkthrough marks drawing', () => {
  it('builds a smooth path through the points', () => {
    expect(smoothPath([])).toBe('')
    expect(
      smoothPath([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ]),
    ).toBe('M0 0 Q10 0 10 5 L10 10')
  })

  // ADR 0138: маркер ведёт путь руки без дрожи, но с теми же началом и концом.
  it('steadies the hand path and keeps where it starts and ends', () => {
    const hand = [
      { x: 0, y: 0 },
      { x: 10, y: 4 },
      { x: 20, y: -4 },
      { x: 30, y: 0 },
    ]
    const steady = steadyPoints(hand)

    expect(steady[0]).toEqual(hand[0])
    expect(steady.at(-1)).toEqual(hand.at(-1))
    expect(steady.length).toBeGreaterThan(hand.length)
    expect(Math.max(...steady.map((point) => Math.abs(point.y)))).toBeLessThan(4)
    expect(steadyPoints(hand.slice(0, 2))).toEqual(hand.slice(0, 2))
    expect(steadyPoints([])).toEqual([])
  })

  it('dims the whole window but a rounded hole around each highlight', () => {
    const one = spotlightPath(1000, 800, [LIT])

    expect(one.startsWith('M0 0 H1000 V800 H0 Z')).toBe(true)
    expect(one).toContain(`M${BOX.x - PAD + 10} ${BOX.y - PAD}`)
    expect(
      spotlightPath(1000, 800, [LIT, { box: { ...BOX, y: 500 }, pad: 4 }]).match(/Z/g),
    ).toHaveLength(3)
  })

  // Переход CSS по `d` ведёт вырез к новому месту, только если путь той же формы (ADR 0135).
  it('keeps the same path shape when one highlight replaces another', () => {
    const shape = (path: string) => path.replace(/-?[\d.]+/g, '0')

    expect(shape(spotlightPath(1000, 800, [LIT]))).toBe(
      shape(spotlightPath(1000, 800, [{ box: { x: 600, y: 50, width: 20, height: 400 }, pad: 3 }])),
    )
  })

  it('rounds a cutout no more than half its side', () => {
    expect(cutoutOf({ x: 10, y: 10, width: 0, height: 0 }, PAD).radius).toBe(PAD)
    expect(cutoutOf(BOX, PAD)).toMatchObject({ x: 90, y: 190, width: 140, height: 50 })
  })

  // ADR 0246: у тесного соседа поле уже, и скругление не срезает уголок подсвеченного.
  it('takes the pad of the highlight and rounds a narrow one less', () => {
    expect(cutoutOf(BOX, 2)).toEqual({ x: 98, y: 198, width: 124, height: 34, radius: 6 })
  })

  it('keeps the hand path sparse', () => {
    const start = [{ x: 0, y: 0 }]

    expect(nextPoints(start, { x: POINT_STEP - 1, y: 0 })).toEqual(start)
    expect(nextPoints(start, { x: POINT_STEP + 1, y: 0 })).toHaveLength(2)
    expect(nextPoints([], { x: 1, y: 1 })).toEqual([{ x: 1, y: 1 }])
  })
})
