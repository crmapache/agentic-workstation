import { it, expect } from 'vitest'

import { BATCH_MS } from '../wire/channels'
import { FramePace } from './frame-pace'

it('много кадров - пачки реже, тихо - снова часто', () => {
  let now = 1_000_000
  const pace = new FramePace(() => now)
  const second = (frames: number) => {
    for (let sent = 0; sent < frames; sent += 1) pace.note()
    now += 1000
  }

  expect(pace.batchMs()).toBe(BATCH_MS)

  for (let at = 0; at < 10; at += 1) second(60)
  expect(pace.batchMs()).toBeGreaterThan(BATCH_MS)

  now += 20_000
  expect(pace.batchMs()).toBe(BATCH_MS)
})
