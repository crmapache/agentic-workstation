import { it, expect, describe } from 'vitest'

import { MEGABYTE } from './account-space.constants'
import { usedOf, spaceLabel, spaceLevel } from './account-space.utils'

const space = (used: number) => ({
  limit: 500 * MEGABYTE,
  records: MEGABYTE,
  files: 0,
  artifacts: used * MEGABYTE - MEGABYTE,
  reserved: 0,
})

describe('место аккаунта словами', () => {
  it('подписи: килобайты у мелкого, десятые у мегабайт', () => {
    expect([0, 300, 40_000, 4.84 * MEGABYTE, 500 * MEGABYTE].map(spaceLabel)).toEqual([
      '0 MB',
      '1 KB',
      '39 KB',
      '4.8 MB',
      '500 MB',
    ])
  })

  it('уровни: спокойно, скоро кончится, кончилось; обещанное загрузкам уже занято', () => {
    expect([100, 400, 500].map((used) => spaceLevel(space(used)))).toEqual(['ok', 'high', 'full'])
    expect(usedOf({ ...space(10), reserved: MEGABYTE })).toBe(11 * MEGABYTE)
  })
})
