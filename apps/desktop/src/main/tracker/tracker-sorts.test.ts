import { it, expect, describe, afterEach } from 'vitest'

import type { AiChoice } from '@shared/ide-prefs'
import type { TrackerCardFields } from '@shared/tracker'
import { dayGroupId } from '@shared/tracker-days'
import type { TrackerSorted, TrackerSorting } from '@shared/tracker-sort'

import type { AskProvider } from '../providers/ask-provider'
import type { AskOnceResult } from '../providers/run-stream/ask-once'
import { trackerSorts } from './tracker-sorts'
import { PLACE, trackerKit } from './tracker-test-kit'

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

const CHAIN: AiChoice[] = [
  { provider: 'claude', model: 'opus', effort: 'xhigh' },
  { provider: 'codex', model: '', effort: '' },
]

// 2026-12-22 14:05 местного времени, вторник.
const NOW = new Date(2026, 11, 22, 14, 5).getTime()

type Asked = Parameters<AskProvider>[1] & { provider: string }

/** Доска с группой и подставным провайдером: answers - ответы по порядку вопросов. */
const sortKit = async (answers: (() => AskOnceResult | Promise<AskOnceResult>)[]) => {
  const kit = await trackerKit({ now: () => NOW })

  kits.push(kit)

  const listId = await kit.make({ kind: 'list.create', title: 'Improving', template: 'week' })
  const groupId = dayGroupId(listId, '2026-12-24')
  const asked: Asked[] = []
  const sorted: TrackerSorted[] = []
  let views: TrackerSorting[] = []
  const sorts = trackerSorts({
    tracker: kit.service,
    ask: async (provider, ask) => {
      asked.push({ ...ask, provider })

      return (await answers.shift()?.()) ?? { error: 'нет ответа' }
    },
    chain: () => CHAIN,
    cwd: '/tmp/aw-sort',
    onChange: (next) => {
      views = next
    },
    onSorted: (one) => sorted.push(one),
    now: () => NOW,
  })
  const card = (title: string, fields: Partial<TrackerCardFields> = {}) =>
    kit.make({ kind: 'card.create', groupId, fields: { title, ...fields } })
  const titles = async () =>
    (await kit.service.board(PLACE)).lists[0]?.groups[0]?.tasks.map((one) => one.title)
  const settled = async () => {
    await expect.poll(() => views.filter((one) => !one.failure).length).toBe(0)

    return views
  }

  return { ...kit, groupId, asked, sorted, sorts, card, titles, settled }
}

const says =
  (order: string[], why = 'Сначала #3.') =>
  (): AskOnceResult => ({
    text: '',
    output: { order, why },
  })

describe('сортировка группы ИИ (ADR 0275)', () => {
  it('порядок встаёт сам, «Undo» возвращает прежний, модель - из настройки', async () => {
    const kit = await sortKit([says(['#3', '#1', '#2'])])

    await kit.card('Табель')
    await kit.card('Почта')
    await kit.card('Ответить банку')
    kit.sorts.start(PLACE, kit.groupId)
    expect(await kit.settled()).toEqual([])

    expect(await kit.titles()).toEqual(['Ответить банку', 'Табель', 'Почта'])
    expect(kit.asked[0]).toMatchObject({ provider: 'claude', model: 'opus', effort: 'xhigh' })
    expect(kit.sorted).toMatchObject([
      { projectPath: PLACE.rootPath, title: 'Thu, Dec 24', why: 'Сначала #3.' },
    ])

    const undo = kit.sorted[0]?.undo

    if (!undo) throw new Error('вернуть нечем')

    await kit.apply(undo)
    expect(await kit.titles()).toEqual(['Табель', 'Почта', 'Ответить банку'])
  })

  it('модель видит срок, приоритет, ожидания, лог и день колонки, а сделанное - только списком', async () => {
    const kit = await sortKit([says(['#2'])])
    const review = await kit.card('Ревью', {
      due: { date: '2026-12-24', time: '10:00' },
      priority: 1,
    })

    await kit.card('Мерж', {
      blockedBy: [review],
      obstacles: [{ id: '', text: 'ответ Кори', done: false }],
    })
    await kit.card('Созвон', { done: true, description: 'секрет сделанного' })
    await kit.apply({ kind: 'comment.create', cardId: review, text: 'Кори ждёт до обеда' })
    kit.sorts.start(PLACE, kit.groupId)
    await kit.settled()

    const prompt = kit.asked[0]?.prompt ?? ''

    expect(prompt).toContain('Now: Tuesday 2026-12-22 14:05')
    expect(prompt).toContain('the column of Thursday 2026-12-24')
    expect(prompt).toContain('Due: Thursday 2026-12-24 10:00. Priority: 1.')
    expect(prompt).toContain('Waits for: #1 Ревью; ответ Кори.')
    expect(prompt).toContain('Holds up other tasks: #2 Мерж')
    expect(prompt).toContain('Кори ждёт до обеда')
    expect(prompt).toContain('not to sort: #3 Созвон')
    expect(prompt).not.toContain('секрет сделанного')
    // Модель поставила бы ждущую первой - доска так не встанет: порядок прежний, вернуть нечего.
    expect(await kit.titles()).toEqual(['Ревью', 'Мерж', 'Созвон'])
    expect(kit.sorted[0]?.undo).toBeNull()
  })

  it('не ответил основной или ответил не о том - спрашивается запасной; все - отказ со словами', async () => {
    const kit = await sortKit([
      () => ({ error: 'usage limit' }),
      says(['#2', '#1']),
      () => ({ error: 'usage limit' }),
      says(['#77']),
    ])

    await kit.card('A')
    await kit.card('B')
    kit.sorts.start(PLACE, kit.groupId)
    await kit.settled()
    expect(kit.asked.map((one) => one.provider)).toEqual(['claude', 'codex'])
    expect(await kit.titles()).toEqual(['B', 'A'])

    kit.sorts.start(PLACE, kit.groupId)

    const [failed] = await kit.settled()

    expect(failed?.failure).toEqual({
      error: 'noAnswer',
      detail: 'claude: usage limit\ncodex: the answer names no task of the group.',
    })
    expect(await kit.titles()).toEqual(['B', 'A'])
  })

  it('отменённая не двигает доску и не идёт к запасному, вторая на ту же группу не заводится', async () => {
    let answer: (result: AskOnceResult) => void = () => undefined
    const kit = await sortKit([
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    ])

    await kit.card('A')
    await kit.card('B')

    const [first] = kit.sorts.start(PLACE, kit.groupId)

    expect(kit.sorts.start(PLACE, kit.groupId)).toHaveLength(1)
    await expect.poll(() => kit.asked.length).toBe(1)
    expect(kit.sorts.drop(first?.id ?? '')).toEqual([])
    expect(kit.asked[0]?.signal?.aborted).toBe(true)
    answer({ error: 'cancelled' })
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(kit.asked).toHaveLength(1)
    expect(kit.sorted).toEqual([])
    expect(await kit.titles()).toEqual(['A', 'B'])
  })

  it('пока модель думала, добавили и сделали: порядок ложится на нынешнюю доску', async () => {
    const kit = await sortKit([
      async () => {
        await kit.card('Новая')
        await kit.apply({ kind: 'card.update', id: first, fields: { done: true } })

        return says(['#1', '#3', '#2'])()
      },
    ])
    const first = await kit.card('A')

    await kit.card('B')
    await kit.card('C')
    kit.sorts.start(PLACE, kit.groupId)
    await kit.settled()

    expect(await kit.titles()).toEqual(['C', 'B', 'Новая', 'A'])
  })

  it('день опустел (колонку удалили) - отказ, который можно убрать', async () => {
    const kit = await sortKit([
      async () => {
        const [list] = (await kit.service.board(PLACE)).lists

        for (const { id } of list?.groups[0]?.tasks ?? [])
          await kit.apply({ kind: 'card.delete', id })

        return says(['#2', '#1'])()
      },
    ])

    await kit.card('A')
    await kit.card('B')
    kit.sorts.start(PLACE, kit.groupId)

    const [failed] = await kit.settled()

    expect(failed?.failure?.error).toBe('gone')
    expect(kit.sorts.drop(failed?.id ?? '')).toEqual([])
  })
})
