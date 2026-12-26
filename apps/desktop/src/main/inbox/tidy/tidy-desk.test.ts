import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { InboxItem, InboxState } from '@shared/inbox'
import { HOUR_MS } from '@shared/time-units'

import { action, blankItem } from '../inbox-items'
import { InboxService } from '../inbox-service'
import type { StoredInbox } from '../inbox-service'
import type { AskProvider } from '../../providers/ask-provider'
import type { JsonFile } from '../../storage/json-file'
import type { AskOnceResult } from '../../providers/run-stream/ask-once'
import { TIDY_BATCH, InboxTidyDesk } from './tidy-desk'

/**
 * Уборка ленты уведомлений ИИ (ADR 0290) на настоящей ленте с подставной моделью: что закрывается,
 * чего она тронуть не может, отмена, отказ и возврат.
 */

const NOW = new Date(2026, 11, 26, 9, 30).getTime()

type Asked = Parameters<AskProvider>[1] & { provider: string }

type Reply = (ask: Asked) => AskOnceResult | Promise<AskOnceResult>

/** Ответ модели: ключи, которые закрыть; прочие показанные ей - оставить. */
const clearing =
  (...keys: string[]): Reply =>
  ({ prompt }) => ({
    text: '',
    output: {
      notifications: [...prompt.matchAll(/^## (n\d+)$/gm)].map(([, key = '']) => ({
        key,
        why: `about ${key}`,
        clear: keys.includes(key) || keys.includes('all'),
      })),
    },
  })

/** Ответ, который приходит, когда тест скажет. */
const later = () => {
  let answer: (result: AskOnceResult) => void = () => undefined
  const wait = new Promise<AskOnceResult>((resolve) => {
    answer = resolve
  })

  return { reply: () => wait, answer }
}

const kit = async (replies: Reply[], stored: InboxItem[] = []) => {
  const states: InboxState[] = []
  const asked: Asked[] = []
  const written: StoredInbox[] = []
  const inbox = await InboxService.load(
    {
      read: () => Promise.resolve({ items: stored }),
      write: (value: StoredInbox) => {
        written.push(structuredClone(value))

        return Promise.resolve()
      },
    } as unknown as JsonFile<StoredInbox>,
    { onState: (state) => states.push(state), onArrived: () => undefined },
  )

  inbox.tidy = new InboxTidyDesk({
    items: () => inbox.all(),
    clear: (chosen) => inbox.tidyAway(chosen),
    putBack: (ids, keep) => inbox.putBack(ids, keep),
    changed: () => inbox.announce(),
    ask: async (provider, ask) => {
      const full = { ...ask, provider }

      asked.push(full)

      return (await replies.shift()?.(full)) ?? { error: 'нет ответа' }
    },
    choice: () => ({ provider: 'claude', model: '' }),
    cwd: '/tmp/aw-tidy',
    place: () => ({
      now: Date.now(),
      projectOf: () => null,
      sources: { task: () => undefined, runs: () => [], cards: () => [], calendars: () => [] },
    }),
  })

  const { tidy } = inbox
  const post = (patch: Partial<InboxItem> & { title: string }) =>
    inbox.post(blankItem({ kind: 'message', ...patch })).id
  const item = (id: string) => inbox.all().find((one) => one.id === id)
  const open = () =>
    inbox
      .all()
      .filter((one) => one.doneAt === 0)
      .map((one) => one.title)
  const settled = async () => {
    await vi.waitFor(() => {
      expect(inbox.view().tidy?.state).not.toBe('working')
    })

    return inbox.view().tidy
  }
  const run = async () => {
    tidy.start()

    return settled()
  }

  return { inbox, tidy, states, asked, written, post, item, open, settled, run }
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] })
})

afterEach(() => vi.useRealTimers())

describe('уборка ленты ИИ (ADR 0290)', () => {
  it('закрывает решённое моделью с причиной, остальное стоит; модель - служебная', async () => {
    const { post, run, item, open, asked, states } = await kit([clearing('n2')])
    const old = post({ title: 'Standup', source: 'Calendar' })

    vi.advanceTimersByTime(1000)
    post({ title: 'PR #43: take it?' })

    expect(await run()).toEqual({ state: 'done', cleared: 1, canUndo: true })
    expect(open()).toEqual(['PR #43: take it?'])
    expect(item(old)).toMatchObject({
      outcome: 'tidied',
      tidied: { reason: 'about n2', wasRead: false },
    })
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({ provider: 'claude', model: 'sonnet', cwd: '/tmp/aw-tidy' })
    expect(states.some((state) => state.tidy?.state === 'working')).toBe(true)
  })

  it('ждущее ответа, просьбу хранилища и запланированное модель не видит и не закроет', async () => {
    const { post, run, open, asked } = await kit([clearing('all')])

    for (const kind of ['question', 'permission', 'plan'] as const) {
      post({ title: `Ask ${kind}`, kind, requestId: kind })
    }
    post({ title: 'Fill the key', actions: [action('openVault', { value: 'e1' })] })
    post({ title: 'Tomorrow', kind: 'reminder', deliverAt: NOW + HOUR_MS })
    post({ title: 'Old note' })

    expect(await run()).toMatchObject({ cleared: 1 })
    expect([...open()].sort()).toEqual([
      'Ask permission',
      'Ask plan',
      'Ask question',
      'Fill the key',
      'Tomorrow',
    ])

    const prompt = asked[0]?.prompt ?? ''

    expect(prompt).toContain('Old note')
    expect(prompt).not.toMatch(/Ask |Fill the key|Tomorrow/)
  })

  it('нечего разбирать - модель не спрашивают', async () => {
    const { post, run, asked } = await kit([])

    post({ title: 'Ask', kind: 'question', requestId: 'q' })

    expect(await run()).toEqual({ state: 'done', cleared: 0, canUndo: false })
    expect(asked).toHaveLength(0)
  })

  it('«Undo» возвращает всё как было: открытым и таким же непрочитанным', async () => {
    const { inbox, tidy, post, run, item } = await kit([clearing('all'), clearing('all')])
    const fresh = post({ title: 'Not opened' })
    const seen = post({ title: 'Opened' })

    inbox.markRead([seen])

    const readAt = item(seen)?.readAt

    vi.advanceTimersByTime(5000)
    await run()
    tidy.undo()

    expect(item(fresh)).toMatchObject({ doneAt: 0, readAt: 0, outcome: '', tidied: null })
    expect(item(seen)).toMatchObject({ doneAt: 0, readAt, tidied: null })
    expect(inbox.view().tidy).toBeNull()
    // «Undo» - не «оставь навсегда»: повторная уборка разбирает их снова.
    expect(await run()).toMatchObject({ cleared: 2 })
  })

  it('возвращённое поштучно следующая уборка не трогает, пока его не заменили новым', async () => {
    const { inbox, post, run, item, open } = await kit([clearing('all'), clearing('all')])
    const kept = post({ title: 'Mine', key: 'k' })

    post({ title: 'Noise' })
    await run()
    inbox.putBack([kept], true)

    expect(open()).toEqual(['Mine'])
    expect(await run()).toMatchObject({ cleared: 0 })

    vi.advanceTimersByTime(1000)
    post({ title: 'Mine, news', key: 'k' })

    expect(item(kept)).toMatchObject({ title: 'Mine, news', keep: false })
    expect(await run()).toMatchObject({ cleared: 1 })
  })

  it('возвращается только закрытое уборкой: крестик и нажатая кнопка - нет', async () => {
    const { inbox, post, item } = await kit([])
    const id = post({ title: 'Closed by hand' })

    inbox.dismiss([id])
    inbox.putBack([id], true)

    expect(item(id)?.outcome).toBe('dismissed')
  })

  it('пришло или сменилось, пока модель думала, - остаётся: о нём она не судила', async () => {
    const wait = later()
    const { tidy, post, open, item, settled, asked } = await kit([wait.reply])
    const keyed = post({ title: 'Draft 1', key: 'draft' })

    post({ title: 'Old' })
    tidy.start()
    await vi.waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    vi.advanceTimersByTime(1000)
    post({ title: 'Draft 2', key: 'draft' })
    post({ title: 'Just came' })
    wait.answer(await clearing('all')(asked[0] as Asked))

    expect(await settled()).toMatchObject({ cleared: 1 })
    expect([...open()].sort()).toEqual(['Draft 2', 'Just came'])
    expect(item(keyed)?.tidied).toBeNull()
  })

  it('отмена гасит вопрос, поздний ответ ленту не трогает', async () => {
    const wait = later()
    const { inbox, tidy, post, open, asked } = await kit([wait.reply])

    post({ title: 'Old' })
    tidy.start()
    await vi.waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    tidy.drop()

    expect(asked[0]?.signal?.aborted).toBe(true)

    wait.answer(await clearing('all')(asked[0] as Asked))
    await vi.advanceTimersByTimeAsync(10)

    expect(open()).toEqual(['Old'])
    expect(inbox.view().tidy).toBeNull()
  })

  it('отказ и негодный ответ: лента нетронута, повтор идёт заново', async () => {
    const { post, run, open } = await kit([
      () => ({ error: 'Usage limit reached' }),
      () => ({ text: 'I cannot help', output: null }),
      clearing('all'),
    ])

    post({ title: 'Old' })

    expect(await run()).toEqual({
      state: 'failed',
      error: 'noAnswer',
      detail: 'Usage limit reached',
    })
    expect(await run()).toMatchObject({ state: 'failed', error: 'noAnswer' })
    expect(open()).toEqual(['Old'])
    expect(await run()).toMatchObject({ state: 'done', cleared: 1 })
  })

  it('второе нажатие, пока идёт первое, второго вопроса не задаёт', async () => {
    const { tidy, post, settled, asked } = await kit([clearing('all')])

    post({ title: 'Old' })
    tidy.start()
    tidy.start()

    expect(await settled()).toMatchObject({ cleared: 1 })
    expect(asked).toHaveLength(1)
  })

  it('длинная лента - пачками; отказ любой пачки не закрывает ничего', async () => {
    const many = Array.from({ length: TIDY_BATCH + 5 }, (_, index) =>
      blankItem({
        kind: 'message',
        title: `Note ${index}`,
        arrivedAt: NOW - index,
        deliverAt: NOW - index,
      }),
    )
    const broken = await kit([clearing('all'), () => ({ error: 'offline' })], many)

    expect(await broken.run()).toMatchObject({ state: 'failed' })
    expect(broken.open()).toHaveLength(TIDY_BATCH + 5)

    const whole = await kit([clearing('all'), clearing('all')], many)

    expect(await whole.run()).toMatchObject({ cleared: TIDY_BATCH + 5 })
    expect(whole.asked).toHaveLength(2)
  })

  it('итог уходит через час, а возврат закрытого переживает перезапуск IDE', async () => {
    const { inbox, post, run, written } = await kit([clearing('all')])
    const id = post({ title: 'Old' })

    await run()
    vi.advanceTimersByTime(HOUR_MS)

    expect(inbox.view().tidy).toBeNull()

    const next = await kit([], written.at(-1)?.items)

    next.inbox.putBack([id], true)

    expect(next.item(id)).toMatchObject({ doneAt: 0, keep: true })
  })

  it('«Clear» закрытых: возвращать нечего, «Undo» больше нет', async () => {
    const { inbox, post, run } = await kit([clearing('all')])

    post({ title: 'Old' })
    await run()
    inbox.clearDone()

    expect(inbox.view().tidy).toEqual({ state: 'done', cleared: 1, canUndo: false })
  })
})
