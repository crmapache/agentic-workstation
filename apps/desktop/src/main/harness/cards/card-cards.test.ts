import { rmSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, afterAll, describe } from 'vitest'

import type { HarnessCard } from '@shared/harness'

import { BATCH_ITEMS, CARD_KEEP_MS } from '../harness.constants'
import { cardKey, CardCache } from './card-cache'
import { cardsOf, itemCode, parseCard, cardsPrompt } from './card-prompt'
import type { CardJob } from './card-sync'
import { batchesOf, describe as describeCards } from './card-sync'

const folder = mkdtempSync(join(tmpdir(), 'harness-cards-'))

afterAll(() => rmSync(folder, { recursive: true, force: true }))

const CARD: HarnessCard = {
  title: 'Decision log',
  summary: 'Writes an ADR.',
  details: ['Numbers it'],
}

const job = (key: string, size = 10): CardJob => ({
  key,
  subject: {
    provider: 'claude',
    level: 'user',
    kind: 'skill',
    name: key,
    trigger: { type: 'invoke', command: `/${key}`, model: true },
    content: 'x'.repeat(size),
  },
})

describe('card prompt', () => {
  it('reads cards by item code and drops strangers and empty ones', () => {
    const cards = cardsOf(
      {
        cards: [
          { id: itemCode(1), title: ' Two ', summary: 'S', details: ['a', 7, ''] },
          { id: itemCode(4), title: 'Out of batch', summary: 'S', details: [] },
          { id: '1', title: 'A number, not a code', summary: 'S', details: [] },
          { id: itemCode(0), title: '', summary: 'no title', details: [] },
        ],
      },
      3,
    )

    expect([...cards.keys()]).toEqual([1])
    expect(cards.get(1)).toEqual({ title: 'Two', summary: 'S', details: ['a'] })
  })

  it('keeps names as facts in the prompt and asks for the chosen language', () => {
    const prompt = cardsPrompt([job('adr').subject], 'ru')

    expect(prompt).toContain('Write every card in Russian.')
    expect(prompt).toContain(
      'fires: the person types /adr, or the model picks it by its description',
    )
  })

  // Номера по порядку модель отсчитывала сама, и карточки доставались соседям (ADR 0320).
  it('marks items with codes that cannot be counted, the way the answer is read back', () => {
    const prompt = cardsPrompt([job('first').subject, job('second').subject], 'en')
    const ids = [...prompt.matchAll(/<item id="(\w+)">[\s\S]*?name: (\w+)/g)].map((one) =>
      one.slice(1),
    )

    expect(ids).toEqual([
      [itemCode(0), 'first'],
      [itemCode(1), 'second'],
    ])
    expect(ids.every(([id]) => !/^\d+$/.test(id ?? ''))).toBe(true)
    expect(new Set(Array.from({ length: BATCH_ITEMS }, (_, at) => itemCode(at))).size).toBe(
      BATCH_ITEMS,
    )
  })

  it('rejects a stored card without a summary', () => {
    expect(parseCard({ title: 'T', summary: ' ', details: [] })).toBeNull()
  })
})

describe('batchesOf', () => {
  it('splits by item count and by size', () => {
    const many = Array.from({ length: BATCH_ITEMS + 1 }, (_, at) => job(`s${at}`))

    expect(batchesOf(many).map((batch) => batch.length)).toEqual([BATCH_ITEMS, 1])
    // Текст элемента в промпте обрезан до ITEM_CONTENT_MAX: размер пачки считается по обрезанному.
    const large = Array.from({ length: 5 }, (_, at) => job(`l${at}`, 40_000))

    expect(batchesOf(large).map((batch) => batch.length)).toEqual([4, 1])
  })
})

describe('describe', () => {
  it('saves the cards it got and counts a batch that failed', async () => {
    const onCards = vi.fn()
    const ask = vi
      .fn()
      .mockResolvedValueOnce({
        text: '',
        output: { cards: [{ id: itemCode(0), title: 'A', summary: 'S', details: [] }] },
      })
      .mockResolvedValueOnce({ error: 'limit' })
    const jobs = Array.from({ length: BATCH_ITEMS + 1 }, (_, at) => job(`s${at}`))
    const outcome = await describeCards(
      {
        ask,
        choice: () => ({ provider: 'claude', model: '' }),
        cwd: folder,
        projectPath: null,
        onCards,
      },
      jobs,
      'en',
      new AbortController().signal,
    )

    expect(outcome.failed).toBe(2)
    expect(onCards).toHaveBeenCalledWith(
      new Map([['s0', { title: 'A', summary: 'S', details: [] }]]),
    )
    expect(ask.mock.calls[0]?.[1]).toMatchObject({ model: 'sonnet', effort: 'low', cwd: folder })
  })
})

describe('CardCache', () => {
  it('keys cards by content, language and format, and keeps the last card of an item', async () => {
    const path = join(folder, 'cards.json')
    const cache = await CardCache.open(path)
    const key = cardKey('skill', 'hash1', 'en')

    expect(key).not.toBe(cardKey('skill', 'hash1', 'ru'))
    expect(key).not.toBe(cardKey('skill', 'hash2', 'en'))

    cache.put(key, CARD, ['item'], 'en')
    await cache.flush()

    const reopened = await CardCache.open(path)

    expect(reopened.get(key)).toEqual(CARD)
    expect(reopened.lastOf('item', 'en')).toBe(key)
    expect(reopened.lastOf('item', 'ru')).toBeNull()
  })

  it('drops cards nobody used for a long time', async () => {
    const path = join(folder, 'old.json')
    const cache = await CardCache.open(path)

    cache.put('k', CARD, ['item'], 'en')
    await cache.flush()

    const later = await CardCache.open(path, Date.now() + CARD_KEEP_MS + 1)

    expect(later.get('k')).toBeNull()
    expect(later.lastOf('item', 'en')).toBeNull()
  })
})
