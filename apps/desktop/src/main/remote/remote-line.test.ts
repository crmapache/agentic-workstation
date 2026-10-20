import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach } from 'vitest'

import type { ConversationOptions } from '@shared/claude'
import type { FeedItem } from '@shared/claude-feed'
import { DEFAULT_PANEL_PREFS } from '@shared/claude-prefs'

import type { ClaudeService } from '../claude/claude-service'
import { ClaudeWatchers } from '../claude/claude-watchers'
import type { JsonFile } from '../storage/json-file'
import type { AsideListener } from '../claude/panel/aside-desk'
import type { ScenarioService } from '../claude/scenario/scenario-service'
import type { SearchDesk } from '../claude/search/search-desk'
import { RemoteLine } from './remote-line'
import { conversation } from './__fixtures__/conversation'
import { readFrame, pairedPhone } from './__fixtures__/webcrypto-phone'
import { openProjectKey } from './bridge/inventory'
import type { SocketLike } from './link/relay-link'
import type { StoredRemote } from './store/remote-state'
import { RemoteStore } from './store/remote-store'

type Wire = Record<string, unknown>

const lines: RemoteLine[] = []

afterEach(() => {
  for (const line of lines.splice(0)) line.stop()
})

const wait = () => new Promise((resolve) => setTimeout(resolve, 20))

/**
 * Линия удалённого доступа целиком (агент, мост, доставка, дверь, факты) над подделками
 * разговоров, сценариев и поиска; релей - подделка сокета, телефон - на WebCrypto.
 */
const setup = async () => {
  const root = await mkdtemp(join(tmpdir(), 'remote-line-'))
  const metas = [conversation({ projectPath: root, title: '', titleSource: 'default' })]
  const watchers = new ClaudeWatchers()
  const seen = {
    paired: 0,
    phoneActions: [] as string[],
    watching: [] as [string, number][],
    options: [] as [string, ConversationOptions][],
    asides: [] as AsideListener[],
  }
  const claude = {
    getState: () => ({
      conversations: metas,
      prefs: { ...DEFAULT_PANEL_PREFS, gaugeVivid: 40 },
      accounts: { current: '', usage: {} },
      commandsByProject: {},
      models: [],
    }),
    runtime: (id: string) => ({ meta: metas.find((meta) => meta.id === id), held: [] }),
    actions: {
      watchers,
      setOptions: (id: string, options: ConversationOptions) => seen.options.push([id, options]),
    },
    panel: {
      aside: {
        askFor: (_id: string, _question: string, _history: unknown, listener: AsideListener) =>
          String(seen.asides.push(listener)),
      },
    },
    stats: {
      collector: {
        paired: () => (seen.paired += 1),
        phoneAction: (path: string) => seen.phoneActions.push(path),
        watching: (path: string, count: number) => seen.watching.push([path, count]),
      },
    },
  }
  const search = {
    find: () =>
      Promise.resolve({
        scope: 'project',
        hits: [],
        terms: [],
        counts: { chat: 0, project: 0, conversations: 0 },
        total: 0,
        failed: false,
      }),
  }
  const sent: Uint8Array[] = []
  const socket: SocketLike & { readyState: number } = {
    binaryType: '',
    readyState: 0,
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
    send: (data) => sent.push(new Uint8Array(data)),
    close: () => undefined,
  }
  const store = await RemoteStore.load(
    {
      read: () => Promise.resolve(null),
      write: () => Promise.resolve(),
    } as unknown as JsonFile<StoredRemote>,
    {
      available: () => true,
      seal: (plain: Buffer) => plain.toString('base64'),
      open: (sealed: string) => Buffer.from(sealed, 'base64'),
    },
  )
  const line = new RemoteLine({
    store,
    claude: claude as unknown as ClaudeService,
    scenarios: { watch: () => () => undefined } as unknown as ScenarioService,
    search: search as unknown as SearchDesk,
    listFiles: () => Promise.resolve({ paths: ['src/a.ts'], truncated: false }),
    workspace: {
      getState: () => ({ projects: [{ rootPath: root, name: 'p' }], recentProjects: [] }) as never,
      openRecentProject: () => Promise.reject(new Error('no')),
    },
    createSocket: () => socket,
    relayUrl: 'wss://relay.example',
    onView: () => undefined,
  })

  lines.push(line)
  socket.readyState = 1
  socket.onopen?.({})

  const take = () =>
    sent
      .splice(0)
      .map(readFrame)
      .filter((frame) => frame.to.length === 16 && frame.body.length > 0)
  const phone = await pairedPhone({
    startPairing: () => line.agent.startPairing(),
    approvePairing: () => line.agent.approvePairing(),
    deliver: (frame) => socket.onmessage?.({ data: frame.slice().buffer }),
    take,
  })
  /** Всё, что телефон получил с прошлого раза: ответы вне проекта и события проекта. */
  const received = async () => {
    await wait()

    const bodies = await Promise.all(take().map((frame) => phone.open(frame)))

    return {
      bodies,
      events: bodies.filter((body) => body['k'] === 'event').map((body) => body['b'] as Wire),
    }
  }

  return { root, key: openProjectKey(root), seen, watchers, phone, received }
}

describe('телефон ACC и IDE: всё, что раньше уходило только в журнал', () => {
  it('пара, обзор, подписка, /btw, /fast, поиск и откат - проводом, как с плагином', async () => {
    const { root, key, seen, watchers, phone, received } = await setup()

    expect(seen.paired).toBe(1)

    // Обзор первого экрана: язык и цвет шкал - каждому на линии, ещё до подписки.
    await phone.send({ p: 1, k: 'inventory' })

    const overview = await received()

    expect(overview.bodies.some((body) => body['k'] === 'inventory')).toBe(true)
    expect(overview.events).toContainEqual({ type: 'locale', language: '', ideLanguage: 'en' })
    expect(overview.events).toContainEqual({ type: 'calmColors', vivid: 40, on: true })

    // Подписка: догонка, список файлов для «@» и зритель в статистике.
    await phone.send({ p: 1, k: 'subscribe', pj: key, s: 'c1', q: 0 })

    const watched = await received()

    expect(watched.events.map((event) => event['type'])).toContain('restoreStarted')
    expect(watched.events).toContainEqual({ type: 'files', files: ['src/', 'src/a.ts'] })
    expect(seen.watching).toContainEqual([root, 1])

    // /btw: вопрос уходит панели, ответ через «минуты» - тому же телефону, без сердцебиения.
    const cmd = (body: Wire) => phone.send({ p: 1, k: 'cmd', pj: key, b: body })

    await cmd({ type: 'sideQuestion', sessionId: 'c1', id: 'q1', question: 'why?' })
    await cmd({ type: 'setFastMode', sessionId: 'c1', on: true })
    await cmd({ type: 'setMode', sessionId: 'c1', mode: 'bypassPermissions' })
    await cmd({ type: 'search', sessionId: 'c1', id: 'f1', scope: 'project', query: 'x' })
    await wait()
    seen.asides[0]?.end({ state: 'answered', text: 'because', notice: '' })

    const answered = await received()

    expect(answered.events).toContainEqual({
      type: 'sideAnswer',
      sessionId: 'c1',
      id: 'q1',
      outcome: 'answered',
      text: 'because',
    })
    expect(answered.events).toContainEqual(
      expect.objectContaining({ type: 'searchResults', id: 'f1' }),
    )
    expect(seen.options).toEqual([['c1', { fastMode: true }]])
    // Запрещённое не исполняется и нажатием не считается.
    expect(seen.phoneActions).toEqual([root, root, root])

    // Откат с любой двери: телефон получает обрезку с номером начала убранного.
    const user = {
      kind: 'user',
      id: 'u1',
      parentToolUseId: null,
      text: 'hi',
      time: Date.now(),
      images: [],
      steering: false,
    }

    watchers.feed({ conversationId: 'c1', upserts: [user as FeedItem] })
    watchers.rewound('c1', 'u1')

    const cut = await received()
    const echo = cut.events.find((event) => event['type'] === 'promptEcho')

    expect(cut.events.at(-1)).toMatchObject({ type: 'rewound', uuid: 'u1', fromSeq: echo?.['seq'] })
  })
})
