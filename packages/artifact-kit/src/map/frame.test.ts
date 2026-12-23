/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

import { it, expect, describe } from 'vitest'

import { countriesOf } from './atlas.ts'
import { frameOf } from './frame.ts'
import { mercator } from './mercator.ts'

const file = createRequire(import.meta.url).resolve('world-atlas/countries-10m.json')
const world = countriesOf(JSON.parse(readFileSync(file, 'utf8')))
const at = (frame: ReturnType<typeof frameOf>, lat: number, lon: number) => [
  frame.kx * lon + frame.bx,
  frame.ky * mercator(lat) + frame.by,
]

describe('контур карты', () => {
  it('все точки внутри рамки, своя страна нарисована', () => {
    const points = [
      { lat: 9.93, lon: -84.08 },
      { lat: 10.47, lon: -84.64 },
    ]
    const frame = frameOf(points, world)
    for (const { lat, lon } of points) {
      const [x = 0, y = 0] = at(frame, lat, lon)
      expect(x).toBeGreaterThan(60)
      expect(x).toBeLessThan(frame.width - 60)
      expect(y).toBeGreaterThan(40)
      expect(y).toBeLessThan(frame.height - 40)
    }
    expect(frame.land.length).toBeGreaterThan(500)
  })

  it('одна точка - окрестность, а не пустой лист', () => {
    const frame = frameOf([{ lat: 41.9, lon: 12.5 }], world)

    expect(frame.width / frame.height).toBeCloseTo(1.5, 1)
    expect(frame.land).toMatch(/^M[\d .L-]+Z/)
  })

  it('дальняя дорога не раздувает страницу', () => {
    const frame = frameOf(
      [
        { lat: 55.75, lon: 37.6 },
        { lat: -33.9, lon: 151.2 },
      ],
      world,
    )

    expect(frame.land.length + frame.near.length).toBeLessThan(120_000)
  })
})
