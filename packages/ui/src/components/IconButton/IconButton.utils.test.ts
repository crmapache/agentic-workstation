import { it, expect, describe } from 'vitest'

import { countText } from './IconButton.utils'

describe('countText', () => {
  it('без числа и при нуле капли нет', () => {
    expect(countText(undefined)).toBeNull()
    expect(countText(0)).toBeNull()
    expect(countText(-2)).toBeNull()
    expect(countText(Number.NaN)).toBeNull()
  })

  it('до девяти - само число', () => {
    expect(countText(1)).toBe('1')
    expect(countText(9)).toBe('9')
  })

  it('больше девяти - «9+», две цифры в капле не помещаются', () => {
    expect(countText(10)).toBe('9+')
    expect(countText(240)).toBe('9+')
  })
})
