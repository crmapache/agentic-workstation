import { it, expect, describe } from 'vitest'

import { levelOf } from './mic-level'

describe('mic level (ADR 0154)', () => {
  it('is empty in silence and full for loud speech', () => {
    expect(levelOf(new Float32Array(256))).toBe(0)
    expect(levelOf(new Float32Array(256).fill(0.5))).toBe(1)
    expect(levelOf(new Float32Array(0))).toBe(0)
  })

  it('moves for ordinary speech', () => {
    const level = levelOf(new Float32Array(256).fill(0.1))

    expect(level).toBeGreaterThan(0.2)
    expect(level).toBeLessThan(0.5)
  })
})
