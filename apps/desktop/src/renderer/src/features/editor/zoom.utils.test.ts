import { it, expect, describe } from 'vitest'

import { zoomStep, clampScale, wheelScale, zoomPercent } from './zoom.utils'

const RANGE = { steps: [0.25, 0.5, 0.75, 1, 1.25, 2], min: 0.25, max: 2 }

describe('zoomStep', () => {
  it('со ступени - на соседнюю, между ступенями - на ближайшую в ту сторону', () => {
    expect(zoomStep(1, 1, RANGE)).toBe(1.25)
    expect(zoomStep(1, -1, RANGE)).toBe(0.75)
    expect(zoomStep(0.8, 1, RANGE)).toBe(1)
    expect(zoomStep(0.8, -1, RANGE)).toBe(0.75)
  })

  it('почти ступень считается ступенью, за краями - предел', () => {
    expect(zoomStep(0.7499, 1, RANGE)).toBe(1)
    expect(zoomStep(RANGE.max, 1, RANGE)).toBe(RANGE.max)
    expect(zoomStep(RANGE.min, -1, RANGE)).toBe(RANGE.min)
  })
})

describe('wheelScale', () => {
  it('вверх - крупнее, вниз - мельче, щелчок колеса - не скачок в разы', () => {
    expect(wheelScale(1, -10, RANGE)).toBeGreaterThan(1)
    expect(wheelScale(1, 10, RANGE)).toBeLessThan(1)
    expect(wheelScale(1, 1000, RANGE)).toBe(wheelScale(1, 50, RANGE))
    expect(wheelScale(1, 1000, RANGE)).toBeGreaterThan(0.5)
  })

  it('не выходит за пределы', () => {
    expect(wheelScale(RANGE.max, -50, RANGE)).toBe(RANGE.max)
    expect(wheelScale(RANGE.min, 50, RANGE)).toBe(RANGE.min)
    expect(clampScale(10, RANGE)).toBe(RANGE.max)
  })
})

describe('zoomPercent', () => {
  it('масштаб - целыми процентами', () => {
    expect(zoomPercent(1)).toBe('100%')
    expect(zoomPercent(0.6667)).toBe('67%')
  })
})
