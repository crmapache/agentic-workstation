import { it, expect, describe } from 'vitest'

import { foldMemoryOf } from './fold-memory.utils'

describe('foldMemoryOf', () => {
  it('берёт только записи «ключ → true»', () => {
    expect(foldMemoryOf({ a: true, b: false, c: 'yes', d: 1 })).toEqual({ a: true })
  })

  it('битое и пустое - ничего не запомнено', () => {
    expect(foldMemoryOf(null)).toEqual({})
    expect(foldMemoryOf(undefined)).toEqual({})
    expect(foldMemoryOf('a')).toEqual({})
  })
})
