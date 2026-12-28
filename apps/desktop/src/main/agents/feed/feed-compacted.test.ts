import { it, expect, describe } from 'vitest'

import type { FeedItem } from '@shared/conversation-feed'

import { hasCompacted } from './feed-compacted'

const compact = (pending: boolean): FeedItem => ({
  kind: 'compact',
  id: 'c1',
  parentToolUseId: null,
  pending,
  startedAt: 0,
  trigger: 'auto',
  preTokens: 0,
  postTokens: 0,
  durationMs: 0,
})

describe('сжатие истории по ленте', () => {
  it('сжатие идёт - ещё нет, кончилось - да, ленты без него не касается', () => {
    expect(hasCompacted({ upserts: [compact(true)] })).toBe(false)
    expect(hasCompacted({ upserts: [compact(false)] })).toBe(true)
    expect(hasCompacted({ upserts: [] })).toBe(false)
  })
})
