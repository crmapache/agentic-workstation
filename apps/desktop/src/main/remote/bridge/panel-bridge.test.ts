import { it, expect, describe } from 'vitest'

import type { Conversation } from '@shared/claude'
import type { FeedItem } from '@shared/claude-feed'

import { conversation } from '../__fixtures__/conversation'
import { DENIED, ALLOWED, PHONE_ACTIONS, PHONE_BACKGROUND } from '../agent/commands'
import { forPhone, isOverview, PHONE_FILES_BUDGET } from '../agent/facts'
import { blankSeen, diffConversation } from './conversation-diff'
import { Journal } from './journal'
import {
  filesFact,
  localeFact,
  calmColorsFact,
  phoneFileEntries,
  PHONE_FILE_ENTRIES,
} from './project-facts'
import { ShellBridge } from './shell-bridge'

type Wire = { type: string; seq?: number; [field: string]: unknown }

const parsed = (messages: readonly string[]) =>
  messages.map((message) => JSON.parse(message) as Wire)

const userItem = (id: string, change: Partial<FeedItem> = {}): FeedItem =>
  ({
    kind: 'user',
    id,
    parentToolUseId: null,
    text: id,
    time: Date.now(),
    images: [],
    steering: false,
    ...change,
  }) as FeedItem

const bridgeOf = (metaOf: () => Conversation) => {
  const delivered: string[] = []
  const bridge = new ShellBridge(
    { conversations: () => [metaOf()], held: () => [] },
    {
      deliver: (_id, messages) => delivered.push(...messages),
      inventoryChanged: () => undefined,
      push: () => undefined,
    },
  )

  return { bridge, delivered }
}

describe('откат: журнал телефона режется так же, как разговор', () => {
  it('журнал отдаёт номер начала убранного, нумерация идёт дальше', () => {
    const journal = new Journal()

    journal.append('{"type":"a"}', 1)
    journal.append('{"type":"promptEcho","uuid":"u2"}', 2)
    journal.append('{"type":"agent"}', 3)

    expect(journal.cutFrom('"uuid":"u2"')).toBe(2)
    expect(journal.tail(0).entries.map((entry) => entry.seq)).toEqual([1])
    expect(journal.append('{"type":"rewound"}', 4).seq).toBe(4)
    // Сообщения нет в журнале - оно старше его: CLI отрезал там, уходит всё.
    expect(journal.cutFrom('"uuid":"old"')).toBe(1)
    expect(journal.isEmpty()).toBe(true)
  })

  it('мост: обрезка и запись «обрезано» с номером - живым и догоняющим', async () => {
    const meta = conversation({ title: '', titleSource: 'default' })
    const { bridge, delivered } = bridgeOf(() => meta)

    bridge.onChange()
    bridge.onFeedPatch({ conversationId: 'c1', upserts: [userItem('u1')] })
    bridge.onCli('c1', { type: 'assistant', message: { content: [] } })
    bridge.onFeedPatch({ conversationId: 'c1', upserts: [userItem('u2')] })
    bridge.onCli('c1', { type: 'assistant', message: { content: [] } })

    const cutAt = parsed(delivered).find((message) => message['uuid'] === 'u2')?.seq

    bridge.onRewound('c1', 'u2')

    expect(parsed(delivered).at(-1)).toMatchObject({
      type: 'rewound',
      sessionId: 'c1',
      uuid: 'u2',
      fromSeq: cutAt,
    })

    const batch = parsed(await bridge.catchUp('c1', 0))
    const echoes = batch.filter((message) => message.type === 'promptEcho')

    expect(echoes.map((message) => message['uuid'])).toEqual(['u1'])
    expect(batch.some((message) => message.type === 'rewound')).toBe(true)
  })
})

describe('быстрый режим и продолжение работы - словами панели ACC', () => {
  const diff = (meta: Conversation, previous = blankSeen()) =>
    diffConversation({
      wire: 'c1',
      previous,
      meta,
      held: [],
      decisions: new Map(),
      now: 1,
      quiet: false,
    })

  it('просьба быстрого режима - живьём и только переменой', () => {
    const on = diff(conversation({ fastMode: true }))
    const again = diff(conversation({ fastMode: true }), on.seen)
    const off = diff(conversation({ fastMode: false }), on.seen)

    expect(parsed(on.live)).toContainEqual({ type: 'fastMode', sessionId: 'c1', on: true })
    expect(parsed(again.live).some((message) => message.type === 'fastMode')).toBe(false)
    expect(parsed(off.live)).toContainEqual({ type: 'fastMode', sessionId: 'c1', on: false })
    expect(parsed(diff(conversation()).live).some((message) => message.type === 'fastMode')).toBe(
      false,
    )
  })

  it('план продолжения - в журнал: срок в until, снятый - без срока', () => {
    const planned = diff(conversation({ carryOn: { until: 5_000, guess: true } }))
    const dropped = diff(conversation(), planned.seen)

    expect(parsed(planned.journal)).toContainEqual({
      type: 'carryOnWait',
      sessionId: 'c1',
      until: 5_000,
      guess: true,
    })
    expect(parsed(dropped.journal)).toContainEqual({ type: 'carryOnWait', sessionId: 'c1' })
  })

  it('догонка говорит быстрый режим до хвоста журнала', async () => {
    const meta = conversation({ title: '', titleSource: 'default', fastMode: true })
    const { bridge } = bridgeOf(() => meta)

    bridge.onChange()
    bridge.onFeedPatch({ conversationId: 'c1', upserts: [userItem('u1')] })

    const types = parsed(await bridge.catchUp('c1', 0)).map((message) => message.type)

    expect(types.indexOf('fastMode')).toBeGreaterThan(types.indexOf('restoreStarted'))
    expect(types.indexOf('fastMode')).toBeLessThan(types.indexOf('promptEcho'))
  })

  it('слова панели - эхом с пометкой PANEL, неизвестная причина - без неё', () => {
    const meta = conversation({ title: '', titleSource: 'default' })
    const { bridge, delivered } = bridgeOf(() => meta)

    bridge.onChange()
    bridge.onFeedPatch({
      conversationId: 'c1',
      upserts: [userItem('u1', { auto: 'limit' }), userItem('u2', { auto: 'unknown' })],
    })

    const echoes = parsed(delivered).filter((message) => message.type === 'promptEcho')

    expect(echoes[0]).toMatchObject({ uuid: 'u1', auto: 'limit' })
    expect(echoes[1]).not.toHaveProperty('auto')
  })
})

describe('факты для телефона: файлы для «@», язык, цвет шкал', () => {
  it('папка встаёт перед первым своим файлом, со слэшем', () => {
    expect(phoneFileEntries(['a/b/c.ts', 'a/d.ts', 'e.md'])).toEqual([
      'a/',
      'a/b/',
      'a/b/c.ts',
      'a/d.ts',
      'e.md',
    ])
    expect(phoneFileEntries(Array.from({ length: 9_000 }, (_, at) => `f${at}`))).toHaveLength(
      PHONE_FILE_ENTRIES,
    )
  })

  it('большой список режется под кадр головой, а не выбрасывается', () => {
    const paths = Array.from({ length: 4_000 }, (_, at) => `src/deep/folder/file-${at}.ts`)
    const cut = JSON.parse(forPhone('files', filesFact(paths))) as { files: string[] }

    expect(JSON.stringify(cut).length).toBeLessThanOrEqual(PHONE_FILES_BUDGET + 100)
    expect(cut.files.slice(0, 2)).toEqual(['src/', 'src/deep/'])
  })

  it('язык - английский без выбора, цвет - числом и старым «on» с середины', () => {
    expect(JSON.parse(localeFact())).toEqual({ type: 'locale', language: '', ideLanguage: 'en' })
    expect(JSON.parse(calmColorsFact(30))).toEqual({ type: 'calmColors', vivid: 30, on: true })
    expect(JSON.parse(calmColorsFact(100))).toMatchObject({ on: false })
    expect(isOverview('locale') && isOverview('calmColors') && !isOverview('files')).toBe(true)
  })
})

describe('белый список: каждое разрешённое решено как нажатие или как фон', () => {
  it('ровно в одном из двух, запрещённого нет ни в одном', () => {
    for (const type of ALLOWED) {
      expect([PHONE_ACTIONS.has(type), PHONE_BACKGROUND.has(type)].filter(Boolean)).toHaveLength(1)
    }

    for (const type of [...PHONE_ACTIONS, ...PHONE_BACKGROUND]) expect(ALLOWED.has(type)).toBe(true)
    for (const type of DENIED)
      expect(PHONE_ACTIONS.has(type) || PHONE_BACKGROUND.has(type)).toBe(false)
  })
})
