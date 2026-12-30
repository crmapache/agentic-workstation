import { it, expect, describe } from 'vitest'

import { playTime } from './PlayerBar.utils'

describe('время записи', () => {
  it('минуты без нуля впереди, часы - только когда есть', () => {
    expect([0, 7_900, 760_000, 3_725_000].map(playTime)).toEqual([
      '0:00',
      '0:07',
      '12:40',
      '1:02:05',
    ])
  })
})
