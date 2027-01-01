import { rm, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { KIMI_CAPABILITIES } from '@shared/panel-capabilities'

import { kimiAgent } from '../kimi/kimi-agent'
import { JsonFile } from '../storage/json-file'
import type { StoredPanel } from '../agents/panel/panel-state'
import { ORDINARY_POLICIES } from '../project-harness/__fixtures__/ordinary'
import type { FakeCall } from '../providers/acp/__fixtures__/fake-acp-agent'
import { callsOf, fakeCalls, installFakeAgent } from '../providers/acp/__fixtures__/fake-acp-agent'
import type { StoredAcpAccount } from './acp-account'
import { AcpPanel } from './acp-panel'

/**
 * «Отправить сейчас» у агента ACP (Kimi 2.7): второй `session/prompt` посреди хода он отклоняет
 * (`turn.agent_busy`), поэтому кнопка останавливает ход, и сообщение уходит первым по его концу.
 * Поддельный `kimi acp` отказывает так же, как настоящий.
 */

let dir = ''
let panel: AcpPanel | null = null

const WAIT = { timeout: 8000, interval: 50 }

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'acp-send-now-'))
  await installFakeAgent(dir)
})

afterEach(async () => {
  await panel?.shutdown()
  panel = null
  await rm(dir, { recursive: true, force: true })
})

/** Разговор Kimi на панели без окна, поднятый на поддельном агенте. */
const openConversation = async () => {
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

  const id = await panel.openConversation(dir, {})

  return { tabs: panel, id, runtime: panel.runtime(id) }
}

/** Слова каждого `session/prompt`, по порядку. */
const promptTexts = (calls: readonly FakeCall[]) =>
  callsOf(calls, 'session/prompt').map((call) =>
    (call.params?.['prompt'] as { text?: string }[]).map((block) => block.text ?? '').join(''),
  )

describe('отправить сейчас у Kimi', { timeout: 30_000 }, () => {
  it('посреди хода: ход останавливается, сообщение уходит первым, остальная очередь - за ним', async () => {
    const { tabs, id, runtime } = await openConversation()

    await runtime.send({ text: 'wait here', images: [] })
    await vi.waitFor(() => expect(runtime.meta.status).toBe('running'), WAIT)
    await runtime.enqueue({ text: 'later', images: [] })
    await runtime.enqueue({ text: 'urgent', images: [] })

    const urgent = runtime.meta.queue.find((one) => one.text === 'urgent')

    await tabs.actions.sendQueued(id, urgent?.id ?? '')

    // Встало головой очереди и ждёт конца остановленного хода.
    expect(runtime.meta.queue.map((one) => one.text)).toEqual(['urgent', 'later'])

    await vi.waitFor(async () => {
      expect(promptTexts(await fakeCalls(dir))).toEqual(['wait here', 'urgent', 'later'])
    }, WAIT)
    await vi.waitFor(() => expect(runtime.meta.status).toBe('idle'), WAIT)

    const calls = await fakeCalls(dir)

    expect(callsOf(calls, 'session/cancel')).toHaveLength(1)
    expect(runtime.meta.queue).toEqual([])
    expect(runtime.meta.queueHold).toBeUndefined()
    expect(runtime.meta.outcome).toBe('done')
  })

  it('без хода сообщение уходит сразу, ничего не останавливая', async () => {
    const { tabs, id, runtime } = await openConversation()

    await runtime.send({ text: 'wait here', images: [] })
    await vi.waitFor(() => expect(runtime.meta.status).toBe('running'), WAIT)
    await runtime.enqueue({ text: 'next', images: [] })
    // Stop человека: очередь ждёт его следующего сообщения.
    runtime.interrupt()
    await vi.waitFor(() => expect(runtime.meta.queueHold).toBe('paused'), WAIT)

    await tabs.actions.sendQueued(id, runtime.meta.queue[0]?.id ?? '')
    await vi.waitFor(async () => {
      expect(promptTexts(await fakeCalls(dir))).toEqual(['wait here', 'next'])
    }, WAIT)

    expect(callsOf(await fakeCalls(dir), 'session/cancel')).toHaveLength(1)
  })
})
