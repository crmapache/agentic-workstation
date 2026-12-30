import { rm, mkdir, mkdtemp, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { FeedItem } from '@shared/conversation-feed'

import { decodeRows } from '@agentic-workstation/live-view/track'
import type { LivePicture } from '@agentic-workstation/live-view/view'

import { LiveDesk } from '../live-view/live-desk'
import type { LiveLook, LiveSourcePort } from '../live-view/live-view.types'
import { RecordingDesk } from './recording-desk'
import type { RecordedChat } from './recording-desk'
import { KEPT_MS, RecordingStore } from './recording-store'
import type { StoredRecording } from './recording-store'

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'aw-recordings-'))
})
afterEach(() => rm(dir, { recursive: true, force: true }))

const PAGE: LiveLook = { isPaused: false, title: 'Билеты', host: 'renfe.com' }

const toolItem = (id: string, server: string): FeedItem =>
  ({ id, kind: 'tool', name: server, action: { kind: 'mcp', server, tool: 'click' } }) as FeedItem

const setup = async ({ isOn = true } = {}) => {
  let now = 1_000_000
  let look: LiveLook | null = null
  let listener: (id: string) => void = () => undefined
  let take: ((picture: LivePicture) => void) | null = null
  let chat: RecordedChat | null = { projectPath: '/p', sessionId: '', isWorking: true }
  const timers: (() => void)[] = []
  const source: LiveSourcePort = {
    kind: 'browser',
    look: () => look,
    open: (_id, _wish, taker) => {
      take = taker

      return () => {
        take = null
      }
    },
    onChange: (heard) => {
      const before = listener

      listener = (id) => {
        before(id)
        heard(id)
      }

      return () => undefined
    },
  }
  const store = await RecordingStore.open(dir, () => now)
  const live = new LiveDesk([source], () => chat?.isWorking ?? false)
  const desk = new RecordingDesk({
    live,
    sources: [source],
    store,
    chat: () => chat,
    isOn: () => isOn,
    shrink: (jpeg) => jpeg,
    now: () => now,
    timer: (run) => {
      timers.push(run)

      return () => undefined
    },
  })

  return {
    store,
    desk,
    timers,
    isWatched: () => take !== null,
    work: (next: LiveLook | null) => {
      look = next
      listener('c1')
    },
    shoot: (mark: number, ms = 200) => {
      now += ms
      take?.({ jpeg: new Uint8Array([mark]), pointer: null })
    },
    chatIs: (next: typeof chat) => {
      chat = next
      desk.conversationsChanged()
    },
  }
}

const marks = async (
  store: RecordingStore,
  id: string,
): Promise<(string | number | undefined)[]> => {
  const map = await store.map(id)
  const bytes = await store.read(id, 0, map?.bytes ?? 0)

  return decodeRows(bytes ?? new Uint8Array()).map((row) =>
    'picture' in row ? row.picture.jpeg?.[0] : row.caption.host,
  )
}

describe('записи работы ИИ', () => {
  it('одна запись на ход: от первого кадра до конца хода, под последним вызовом браузера', async () => {
    const { store, desk, work, shoot, chatIs } = await setup()

    work(PAGE)
    desk.heard({ conversationId: 'c1', upserts: [toolItem('t1', 'browser-chrome')] })
    for (let mark = 1; mark <= 8; mark += 1) shoot(mark)
    desk.heard({
      conversationId: 'c1',
      upserts: [toolItem('t2', 'browser-chrome'), toolItem('t3', 'gmail-work')],
    })
    chatIs({ projectPath: '/p', sessionId: 's1', isWorking: true })
    expect(store.of('/p')).toEqual([])

    chatIs({ projectPath: '/p', sessionId: 's1', isWorking: false })
    await desk.shutdown()

    const [recording] = store.of('/p')

    expect(recording).toMatchObject({
      anchor: 't2',
      title: 'Билеты',
      host: 'renfe.com',
      sources: ['browser'],
      durationMs: 1400,
      isAvailable: true,
    })
    expect(await marks(store, recording?.id ?? '')).toEqual(['renfe.com', 1, 2, 3, 4, 5, 6, 7, 8])

    const [from = 0, to = 0] = recording?.poster ?? []
    const [poster] = decodeRows(
      (await store.read(recording?.id ?? '', from, to)) ?? new Uint8Array(),
    )

    expect(poster).toMatchObject({ picture: { jpeg: Buffer.from([8]) } })
    // Открыли заново - запись на месте.
    expect((await RecordingStore.open(dir)).of('/p')).toHaveLength(1)
  })

  it('запас кадров кончился - редеет, но последний вид страницы в записи есть', async () => {
    const { store, desk, work, shoot, chatIs } = await setup()

    work(PAGE)
    desk.heard({ conversationId: 'c1', upserts: [toolItem('t1', 'browser-chrome')] })
    for (let mark = 1; mark <= 100; mark += 1) shoot(mark, 50)
    chatIs({ projectPath: '/p', sessionId: 's1', isWorking: false })
    await desk.shutdown()

    const shots = await marks(store, store.of('/p')[0]?.id ?? '')

    expect(shots.length).toBeLessThan(60)
    expect(shots.at(-1)).toBe(100)
  })

  it('выключено в настройках, один кадр или без вызова браузера - записи нет и папок не осталось', async () => {
    const off = await setup({ isOn: false })

    off.work(PAGE)
    expect(off.isWatched()).toBe(false)

    const { store, desk, work, shoot, chatIs } = await setup()

    work(PAGE)
    shoot(1)
    chatIs(null)
    await desk.shutdown()

    expect(store.of('/p')).toEqual([])
    expect((await readdir(dir)).filter((name) => name !== 'index.json')).toEqual([])
  })

  it('срок вышел или файл стёрли мимо IDE - карточка остаётся, запись недоступна', async () => {
    const { store, desk, work, shoot, chatIs } = await setup()

    work(PAGE)
    desk.heard({ conversationId: 'c1', upserts: [toolItem('t1', 'browser-chrome')] })
    for (let mark = 1; mark <= 8; mark += 1) shoot(mark)
    chatIs({ projectPath: '/p', sessionId: 's1', isWorking: false })
    await desk.shutdown()

    const id = store.of('/p')[0]?.id ?? ''

    await rm(join(dir, id), { recursive: true })
    expect(await store.map(id)).toBeNull()
    expect(store.of('/p')).toMatchObject([{ isAvailable: false, poster: null }])
    expect(store.usage()).toEqual({ count: 0, bytes: 0 })
  })

  it('старые уходят по сроку, удалённый чат - вместе с карточками', async () => {
    const row: StoredRecording = {
      id: 'r1',
      projectPath: '/p',
      conversationId: 'c1',
      sessionId: 's1',
      anchor: 't1',
      sources: ['browser'],
      title: '',
      host: '',
      startedAt: 1000,
      durationMs: 5000,
      bytes: 10,
      poster: [0, 10],
      isGone: false,
    }
    const map = { durationMs: 5000, bytes: 10, segments: [] }
    const store = await RecordingStore.open(dir, () => 2000)
    const add = async (one: StoredRecording) => {
      await rm(join(dir, one.id), { recursive: true, force: true })
      await mkdir(join(dir, one.id))
      await store.add(one, map)
    }

    await add(row)
    await add({ ...row, id: 'r2', conversationId: 'c2', sessionId: 's2' })

    const later = await RecordingStore.open(dir, () => 1000 + KEPT_MS + 1)

    expect(later.of('/p')).toMatchObject([{ isAvailable: false }, { isAvailable: false }])

    await later.forgetChat(['other'], 's2')
    expect(later.of('/p').map(({ id }) => id)).toEqual(['r1'])
  })
})
