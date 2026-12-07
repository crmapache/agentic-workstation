import { it, expect, describe } from 'vitest'

import { anchorOf, fitScale } from './ImageView.utils'

const box = (left: number, top: number, width: number, height: number) =>
  ({ getBoundingClientRect: () => ({ left, top, width, height }) }) as unknown as Element

describe('fitScale', () => {
  it('большая картинка уменьшается до места по тесной стороне', () => {
    expect(fitScale({ width: 2000, height: 1000 }, { width: 1000, height: 1000 })).toBe(0.5)
    expect(fitScale({ width: 1000, height: 2000 }, { width: 1000, height: 500 })).toBe(0.25)
  })

  it('маленькая остаётся своего размера, без места и размера - тоже', () => {
    expect(fitScale({ width: 16, height: 16 }, { width: 1000, height: 1000 })).toBe(1)
    expect(fitScale({ width: 2000, height: 1000 }, { width: 0, height: 0 })).toBe(1)
    expect(fitScale({ width: 0, height: 0 }, { width: 100, height: 100 })).toBe(1)
  })
})

describe('anchorOf', () => {
  it('доля картинки под курсором, без курсора - под серединой места', () => {
    const image = box(100, 100, 200, 100)
    const scroll = box(0, 0, 400, 300)

    expect(anchorOf(image, scroll, { clientX: 150, clientY: 125 })).toEqual({
      x: 150,
      y: 125,
      partX: 0.25,
      partY: 0.25,
    })
    expect(anchorOf(image, scroll, undefined)).toEqual({ x: 200, y: 150, partX: 0.5, partY: 0.5 })
  })

  it('картинка не нарисована - держать нечего', () => {
    expect(anchorOf(box(0, 0, 0, 0), box(0, 0, 400, 300), undefined)).toBeNull()
    expect(anchorOf(null, box(0, 0, 400, 300), undefined)).toBeNull()
  })
})
