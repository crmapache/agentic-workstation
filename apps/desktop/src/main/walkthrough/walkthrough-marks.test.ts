import { it, expect, describe } from 'vitest'

import {
  boxOf,
  isDrawn,
  shapeOf,
  boundsOf,
  closeUpOf,
  boxAnchors,
  strokeText,
  strokeAnchors,
} from './walkthrough-marks'

const LINE = [
  { x: 100, y: 200 },
  { x: 300, y: 204 },
]

/** Подчёркивание рукой: чуть волнистое, но линия. */
const WAVY_LINE = [
  { x: 100, y: 200 },
  { x: 150, y: 206 },
  { x: 200, y: 198 },
  { x: 250, y: 205 },
  { x: 300, y: 201 },
]

/** Обвёл место и вернулся почти к началу. */
const LOOP = [
  { x: 200, y: 100 },
  { x: 300, y: 150 },
  { x: 200, y: 200 },
  { x: 100, y: 150 },
  { x: 190, y: 105 },
]

/** Закрасил место зигзагом. */
const SCRIBBLE = [
  { x: 10, y: 10 },
  { x: 80, y: 40 },
  { x: 20, y: 60 },
]

describe('walkthrough geometry (ADR 0135)', () => {
  it('makes a box of two corners in any order, and of a hand path', () => {
    expect(
      boxOf([
        { x: 60, y: 30 },
        { x: 10, y: 10 },
      ]),
    ).toEqual({ x: 10, y: 10, width: 50, height: 20 })
    expect(
      boundsOf([
        { x: 5, y: 9 },
        { x: 1, y: 20 },
        { x: 8, y: 2 },
      ]),
    ).toEqual({
      x: 1,
      y: 2,
      width: 7,
      height: 18,
    })
    expect(boundsOf([])).toEqual({ x: 0, y: 0, width: 0, height: 0 })
  })

  it('checks a highlight by its middle and corners, a marker stroke by its middle', () => {
    expect(boxAnchors({ x: 0, y: 0, width: 10, height: 20 })).toEqual([
      { x: 5, y: 10 },
      { x: 0, y: 0 },
      { x: 10, y: 20 },
    ])
    expect(strokeAnchors(LINE)).toEqual([{ x: 200, y: 202 }])
  })

  // ADR 0138: маркер один, а что человек им сделал - видно по форме пути.
  it('tells a loop around a place, a line and a scribble apart', () => {
    expect(shapeOf(LOOP)).toBe('loop')
    expect(shapeOf(LINE)).toBe('line')
    expect(shapeOf(WAVY_LINE)).toBe('line')
    expect(shapeOf(SCRIBBLE)).toBe('area')
    expect(shapeOf([])).toBe('area')
  })

  it('looks closely at the text above a line, and around a loop', () => {
    const line = closeUpOf(LINE)
    const loop = closeUpOf(LOOP)

    expect(line.y).toBeLessThan(200 - 24)
    expect(line.y + line.height).toBe(204 + 24)
    expect(loop).toEqual({ x: 76, y: 76, width: 248, height: 148 })
  })

  it('tells the model each mark in words', () => {
    expect(strokeText(LINE)).toBe(
      'drew a marker line from (100, 200) to (300, 204) - it underlines or highlights what is there',
    )
    expect(strokeText(LOOP)).toBe('circled the area (100, 100)-(300, 200) with the marker')
    expect(strokeText(SCRIBBLE)).toBe('marked over the area (10, 10)-(80, 60) with the marker')
  })

  it('does not keep a click as a mark', () => {
    expect(isDrawn([{ x: 1, y: 1 }])).toBe(false)
    expect(
      isDrawn([
        { x: 1, y: 1 },
        { x: 4, y: 3 },
      ]),
    ).toBe(false)
    expect(isDrawn(LINE)).toBe(true)
  })
})
