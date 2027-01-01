import { rm, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { KIMI_CAPABILITIES } from '@shared/panel-capabilities'

import { kimiAgent } from '../kimi/kimi-agent'
import { JsonFile } from '../storage/json-file'
import type { StoredPanel } from '../agents/panel/panel-state'
import { ORDINARY_POLICIES } from '../project-harness/__fixtures__/ordinary'
import { callsOf, fakeCalls, installFakeAgent } from '../providers/acp/__fixtures__/fake-acp-agent'
import type { StoredAcpAccount } from './acp-account'
import { AcpPanel } from './acp-panel'
import { holdAcpSession, releaseAcpSession } from './client/acp-held-sessions'

/**
 * Живой разговор вкладки повтором истории не читается: `session/load` вторым процессом (каталог)
 * у Kimi 2.7 пишет в журнал сессии («Paused after agent resume»), и процесс вкладки на следующем
 * ходе получает «Session was updated by another client» - разговор умирает. Так было 2026-11-29:
 * лента новой вкладки ждала повтора, пока у разговора не было id, и звала его, как только id
 * появлялся, - на втором сообщении или когда телефон открывал чат.
 */

let dir = ''
let panel: AcpPanel | null = null

const WAIT = { timeout: 8000, interval: 50 }

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'acp-live-history-'))
  await installFakeAgent(dir)
})

afterEach(async () => {
  await panel?.shutdown()
  panel = null
  await rm(dir, { recursive: true, force: true })
})

const loadPanel = async () => {
  const root = join(dir, 'kimi-root')
  const agent = {
    ...kimiAgent(root),
    locate: () =>
      Promise.resolve({
        binary: join(dir, 'kimi'),
        version: '2.7.0',
        env: process.env as Record<string, string>,
      }),
  }

  panel = await AcpPanel.load(
    new JsonFile<StoredPanel>(join(dir, 'kimi.json')),
    { onState: () => undefined, onFeed: () => undefined, onCall: () => undefined },
    {
      agent,
      capabilities: KIMI_CAPABILITIES,
      root,
      harness: ORDINARY_POLICIES,
      version: '0.0.0',
      accountFile: new JsonFile<StoredAcpAccount>(join(root, 'account.json')),
    },
  )

  return panel
}

/** Тексты сообщений человека в ленте. */
const userTexts = (items: readonly { kind: string; text?: string }[]) =>
  items.filter((item) => item.kind === 'user').map((item) => item.text)

describe('история живого разговора ACP', { timeout: 30_000 }, () => {
  it('новая вкладка: второе сообщение и чтение ленты не открывают сессию вторым процессом', async () => {
    const tabs = await loadPanel()
    const id = await tabs.openConversation(dir, {})
    const runtime = tabs.runtime(id)

    await runtime.send({ text: 'first', images: [] })
    await vi.waitFor(() => expect(runtime.meta.status).toBe('idle'), WAIT)

    // Окно и телефон перечитывают ленту, человек пишет дальше.
    await runtime.getFeed()
    await runtime.send({ text: 'second', images: [] })
    await vi.waitFor(() => expect(runtime.meta.status).toBe('idle'), WAIT)

    const feed = await runtime.getFeed()
    const calls = await fakeCalls(dir)

    expect(callsOf(calls, 'session/load')).toEqual([])
    expect(callsOf(calls, 'session/prompt')).toHaveLength(2)
    expect(userTexts(feed.items as { kind: string; text?: string }[])).toEqual(['first', 'second'])
  })

  it('прошлый разговор, вернувшийся с диска, повторяется один раз, до подъёма сессии', async () => {
    const first = await loadPanel()
    const id = await first.openConversation(dir, {})

    await first.runtime(id).send({ text: 'first', images: [] })
    await vi.waitFor(() => expect(first.runtime(id).meta.status).toBe('idle'), WAIT)
    await first.shutdown()

    const again = await loadPanel()
    const runtime = again.runtime(id)

    await runtime.getFeed()
    await runtime.send({ text: 'second', images: [] })
    await vi.waitFor(() => expect(runtime.meta.status).toBe('idle'), WAIT)
    await runtime.getFeed()

    const calls = await fakeCalls(dir)

    expect(callsOf(calls, 'session/load')).toHaveLength(1)
    expect(callsOf(calls, 'session/resume')).toHaveLength(1)
  })

  it('сессию держит живой процесс - каталог её не повторяет', async () => {
    const tabs = await loadPanel()

    holdAcpSession('session_held')

    try {
      expect(await tabs.catalog.replay('session_held', dir)).toBeNull()
    } finally {
      releaseAcpSession('session_held')
    }

    expect(callsOf(await fakeCalls(dir), 'session/load')).toEqual([])
  })
})
