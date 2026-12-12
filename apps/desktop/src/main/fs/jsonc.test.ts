import { it, expect, describe } from 'vitest'

import { parseJsonc } from './jsonc'

describe('parseJsonc', () => {
  it('drops comments and trailing commas outside strings', () => {
    expect(parseJsonc('{ "a": "https://x" // c\n, "b": [1,], /* d */ }')).toEqual({
      a: 'https://x',
      b: [1],
    })
  })

  it('keeps comment and comma marks inside strings', () => {
    expect(parseJsonc('{ "rule": "a,]", "url": "http://h/*x*/" }')).toEqual({
      rule: 'a,]',
      url: 'http://h/*x*/',
    })
  })

  it('is null for broken text', () => {
    expect(parseJsonc('{ "a": ')).toBeNull()
  })
})
