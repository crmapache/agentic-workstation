import { it, expect, describe } from 'vitest'

import type { GridSlot } from './grid-drag.types'
import { nextCell, cellShifts, cellLanding, clampInGrid } from './grid-drag.utils'

/** Пять плиток в две колонки, шаг 110 на 60: a b / c d / e и пустой угол. */
const SLOTS: GridSlot[] = [
  { id: 'a', x: 0, y: 0 },
  { id: 'b', x: 110, y: 0 },
  { id: 'c', x: 0, y: 60 },
  { id: 'd', x: 110, y: 60 },
  { id: 'e', x: 0, y: 120 },
]

describe('перетаскивание плиток в сетке', () => {
  it('плитка не выходит за свою сетку', () => {
    expect(clampInGrid(SLOTS, 0, { x: -40, y: -40 })).toEqual({ x: 0, y: 0 })
    expect(clampInGrid(SLOTS, 0, { x: 500, y: 500 })).toEqual({ x: 110, y: 120 })
    expect(clampInGrid(SLOTS, 3, { x: -500, y: 20 })).toEqual({ x: -110, y: 20 })
    expect(clampInGrid(SLOTS.slice(0, 1), 0, { x: 30, y: 30 })).toEqual({ x: 0, y: 0 })
  })

  it('место - то, к которому плитка ближе, и с запасом у границы', () => {
    expect(nextCell(SLOTS, 0, 0, { x: 50, y: 0 }, 8)).toBe(0)
    // Граница - на 55: сразу за ней место прежнее, с запасом - новое, и обратно так же.
    expect(nextCell(SLOTS, 0, 0, { x: 57, y: 0 }, 8)).toBe(0)
    expect(nextCell(SLOTS, 0, 0, { x: 60, y: 0 }, 8)).toBe(1)
    expect(nextCell(SLOTS, 0, 1, { x: 53, y: 0 }, 8)).toBe(1)
    expect(nextCell(SLOTS, 0, 0, { x: 100, y: 62 }, 8)).toBe(3)
    expect(nextCell(SLOTS, 4, 4, { x: 5, y: -118 }, 8)).toBe(0)
  })

  it('пустой угол последнего ряда - не место: ближе всего соседние плитки', () => {
    expect([3, 4]).toContain(nextCell(SLOTS, 0, 0, { x: 110, y: 120 }, 8))
  })

  it('соседи переезжают на место рядом, через край ряда - в соседний ряд', () => {
    expect(cellShifts(SLOTS, 0, 3)).toEqual({
      b: { x: -110, y: 0 },
      c: { x: 110, y: -60 },
      d: { x: -110, y: 0 },
    })
    expect(cellShifts(SLOTS, 4, 2)).toEqual({ c: { x: 110, y: 0 }, d: { x: -110, y: 60 } })
    expect(cellShifts(SLOTS, 2, 2)).toEqual({})
  })

  it('брошенная доезжает ровно на новое место', () => {
    expect(cellLanding(SLOTS, 0, 3)).toEqual({ x: 110, y: 60 })
    expect(cellLanding(SLOTS, 4, 1)).toEqual({ x: 110, y: -120 })
    expect(cellLanding(SLOTS, 1, 1)).toEqual({ x: 0, y: 0 })
  })
})
