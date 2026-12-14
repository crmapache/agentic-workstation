import { it, expect, describe } from 'vitest'

import { EditClock } from './edit-clock'

describe('часы правок', () => {
  it('растут и внутри одной миллисекунды', () => {
    const clock = new EditClock('aaaaaaaa', () => 1000)
    const first = clock.tick()
    const second = clock.tick()

    expect(second > first).toBe(true)
  })

  it('не идут назад и продолжают от чужой отметки из будущего', () => {
    let now = 5000
    const clock = new EditClock('aaaaaaaa', () => now)
    const fast = new EditClock('bbbbbbbb', () => 9000)
    const future = fast.tick()

    clock.observe(future)
    now = 4000

    expect(clock.tick() > future).toBe(true)
  })
})
