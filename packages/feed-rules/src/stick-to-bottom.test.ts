import { it, expect, describe } from 'vitest'

import { AT_END_PX, stickAfterResize, stickAfterScroll } from './stick-to-bottom'

const THRESHOLD = 32

describe('держаться ли у низа', () => {
  it('шаг вверх внутри запаса отпускает ленту: тачпад крутит по паре пикселей', () => {
    expect(
      stickAfterScroll({ stuck: true, distance: 4, movedUp: true, threshold: THRESHOLD }),
    ).toBe(false)
    expect(
      stickAfterScroll({ stuck: true, distance: 31, movedUp: true, threshold: THRESHOLD }),
    ).toBe(false)
  })

  it('шаг вверх у самого конца - прижатая прокрутка, лента держится', () => {
    expect(
      stickAfterScroll({ stuck: true, distance: AT_END_PX, movedUp: true, threshold: THRESHOLD }),
    ).toBe(true)
    expect(
      stickAfterScroll({ stuck: false, distance: 0, movedUp: true, threshold: THRESHOLD }),
    ).toBe(true)
  })

  it('докрутил вниз в запас - прилипла; вниз, но ещё далеко - как было', () => {
    expect(
      stickAfterScroll({ stuck: false, distance: 20, movedUp: false, threshold: THRESHOLD }),
    ).toBe(true)
    expect(
      stickAfterScroll({ stuck: false, distance: 200, movedUp: false, threshold: THRESHOLD }),
    ).toBe(false)
    expect(
      stickAfterScroll({ stuck: true, distance: 200, movedUp: false, threshold: THRESHOLD }),
    ).toBe(true)
  })

  it('рост ленты отлистанную не прилепляет, пока она не у самого конца', () => {
    expect(stickAfterResize(false, 10)).toBe(false)
    expect(stickAfterResize(false, 1)).toBe(true)
    expect(stickAfterResize(true, 500)).toBe(true)
  })
})
