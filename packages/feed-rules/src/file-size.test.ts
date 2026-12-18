import { it, expect, describe } from 'vitest'

import { formatBytes } from './file-size'

describe('formatBytes', () => {
  it('байты, килобайты и мегабайты; дробь - только у малых', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(250 * 1024)).toBe('250 KB')
    expect(formatBytes(3 * 1024 * 1024)).toBe('3 MB')
    expect(formatBytes(12.4 * 1024 * 1024)).toBe('12 MB')
  })
})
