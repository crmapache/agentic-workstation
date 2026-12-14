import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import { summaryOf } from './SearchScreen.utils'

const t = ((key: string, values: Record<string, unknown> = {}) =>
  `${key}${JSON.stringify(values)}`) as unknown as TFunction

describe('итог поиска', () => {
  it('итог строкой: сколько из скольких, или почему модель ничего не дала', () => {
    const hit = {
      sessionId: 's',
      anchor: 'a',
      speaker: 'you' as const,
      at: 0,
      title: '',
      messages: 2,
      snippet: 'x',
      spans: [],
    }

    expect(
      summaryOf(t, {
        kind: 'words',
        data: { hits: [hit], total: 3, conversations: 2, failed: false },
      }),
    ).toBe(
      'search.results{"count":3} search.inConversations{"count":2} · search.showing{"shown":1}',
    )
    expect(
      summaryOf(t, {
        kind: 'ai',
        data: { status: 'failed', reason: 'timeout', detail: '' },
      }),
    ).toContain('search.aiFailures.timeout')
    expect(summaryOf(t, { kind: 'ai', data: { status: 'found', hits: [] } })).toBe(
      'search.aiNothing{}',
    )
  })
})
