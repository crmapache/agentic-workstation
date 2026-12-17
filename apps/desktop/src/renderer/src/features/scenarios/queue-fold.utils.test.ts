import { it, expect, describe } from 'vitest'

import { foldedOf } from './queue-fold.utils'

describe('foldedOf', () => {
  it('берёт только записи «id → true»', () => {
    expect(foldedOf({ a: true, b: false, c: 'yes', d: 1 })).toEqual({ a: true })
  })

  it('битое и пустое - ничего не свёрнуто', () => {
    expect(foldedOf(null)).toEqual({})
    expect(foldedOf(undefined)).toEqual({})
    expect(foldedOf('a')).toEqual({})
  })
})
