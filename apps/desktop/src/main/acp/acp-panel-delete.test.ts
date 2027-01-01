import { rm, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { AgentPanelState } from '@shared/conversation'
import { KIMI_CAPABILITIES } from '@shared/panel-capabilities'

import { kimiAgent } from '../kimi/kimi-agent'
import { JsonFile } from '../storage/json-file'
import type { ConversationErased } from '../agents/panel/conversation-erase'
import type { StoredPanel } from '../agents/panel/panel-state'
import { ORDINARY_POLICIES } from '../project-harness/__fixtures__/ordinary'
import { installFakeAgent } from '../providers/acp/__fixtures__/fake-acp-agent'
import type { StoredAcpAccount } from './acp-account'
import { AcpPanel } from './acp-panel'

const PROJECT = '/p/arena'

let dir = ''
let panel: AcpPanel | null = null

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'acp-panel-delete-'))
  await installFakeAgent(dir)
  // Два прошлых разговора проекта у поддельного агента: их открывают из истории.
  await writeFile(join(dir, 'sessions.jsonl'), '"session_1"\n"session_2"\n')
  await writeFile(
    join(dir, 'places.jsonl'),
    `${JSON.stringify({ id: 'session_1', cwd: PROJECT })}\n${JSON.stringify({ id: 'session_2', cwd: PROJECT })}\n`,
  )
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

const tabOf = (state: AgentPanelState, sessionId: string) =>
  state.conversations.find((one) => one.sessionId === sessionId)

const calls = async () =>
  (await readFile(join(dir, 'calls.jsonl'), 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { method?: string; params?: { sessionId?: string } })

describe('удаление разговора панели', () => {
  it('уходит вкладка, её закрытая копия и сессия у агента; соседи стоят', async () => {
    const tabs = await loadPanel()
    const erased: ConversationErased[] = []

    tabs.onErased = (one) => erased.push(one)

    // Разговор открыли, назвали и закрыли - он в «Recently closed»; потом открыли снова.
    const first = tabOf(await tabs.openHistory(PROJECT, 'session_1'), 'session_1')

    await tabs.tabs.rename(first?.id ?? '', 'Secret plan')
    await tabs.tabs.close(first?.id ?? '', false)
    expect(tabs.getState().closedByProject[PROJECT]).toHaveLength(1)

    const again = tabOf(await tabs.openHistory(PROJECT, 'session_1'), 'session_1')
    const neighbour = tabOf(await tabs.openHistory(PROJECT, 'session_2'), 'session_2')
    const { state, complete } = await tabs.deleteConversation(again?.id ?? '')

    expect(complete).toBe(true)
    expect(tabOf(state, 'session_1')).toBeUndefined()
    expect(state.closedByProject[PROJECT] ?? []).toEqual([])
    expect(tabOf(state, 'session_2')?.id).toBe(neighbour?.id)
    // Закрытая копия - тоже: окно забудет её черновик.
    expect(erased).toEqual([
      {
        projectPath: PROJECT,
        sessionId: 'session_1',
        conversationIds: [again?.id, first?.id],
      },
    ])
    expect(
      (await calls()).some(
        (call) => call.method === 'session/delete' && call.params?.sessionId === 'session_1',
      ),
    ).toBe(true)

    // Файл вкладок записан сразу: ни открытой, ни закрытой копии разговора в нём нет.
    expect(await readFile(join(dir, 'kimi.json'), 'utf8')).not.toContain('session_1')
  })

  it('закреплённая вкладка удаляется: человек подтвердил', async () => {
    const tabs = await loadPanel()
    const pinned = tabOf(await tabs.openHistory(PROJECT, 'session_2'), 'session_2')

    tabs.tabs.setPinned(pinned?.id ?? '', true)

    // Закрыть закреплённую нельзя, удалить - можно.
    await tabs.tabs.close(pinned?.id ?? '', false)
    expect(tabOf(tabs.getState(), 'session_2')).toBeDefined()

    const { state } = await tabs.deleteConversation(pinned?.id ?? '')

    expect(tabOf(state, 'session_2')).toBeUndefined()
  })

  it('пустая вкладка без сессии - просто уходит, агенту удалять нечего', async () => {
    const tabs = await loadPanel()
    const id = await tabs.openConversation(PROJECT, {})
    const { state, complete } = await tabs.deleteConversation(id)

    expect(complete).toBe(true)
    expect(state.conversations.some((one) => one.id === id)).toBe(false)
    expect(state.closedByProject[PROJECT] ?? []).toEqual([])
  })

  it('из истории: неоткрытый разговор стирается у агента, открытый - вместе с вкладкой', async () => {
    const tabs = await loadPanel()
    const open = tabOf(await tabs.openHistory(PROJECT, 'session_2'), 'session_2')
    const past = await tabs.deleteHistory(PROJECT, 'session_1')

    expect(past.complete).toBe(true)
    expect(tabOf(past.state, 'session_2')?.id).toBe(open?.id)

    const current = await tabs.deleteHistory(PROJECT, 'session_2')

    expect(tabOf(current.state, 'session_2')).toBeUndefined()

    // Пробная сессия каталога (вход) удаляется своим путём - здесь только разговоры истории.
    const deleted = (await calls())
      .filter((call) => call.method === 'session/delete')
      .map((call) => call.params?.sessionId)
      .filter((id) => id === 'session_1' || id === 'session_2')

    expect(deleted).toEqual(['session_1', 'session_2'])
  })

  it('из истории - только то, что в ней есть: чужой id и другой проект - отказ', async () => {
    const tabs = await loadPanel()

    await expect(tabs.deleteHistory(PROJECT, 'session_9')).rejects.toThrow()
    await expect(tabs.deleteHistory('/p/other', 'session_1')).rejects.toThrow()
    expect(
      (await calls()).some(
        (call) => call.method === 'session/delete' && call.params?.sessionId === 'session_1',
      ),
    ).toBe(false)
  })

  it('закрытая вкладка из «Recently closed» уходит со своим разговором', async () => {
    const tabs = await loadPanel()
    const chat = tabOf(await tabs.openHistory(PROJECT, 'session_1'), 'session_1')

    await tabs.tabs.rename(chat?.id ?? '', 'Secret plan')
    await tabs.tabs.close(chat?.id ?? '', false)

    const { state, complete } = await tabs.deleteClosed(PROJECT, chat?.id ?? '')

    expect(complete).toBe(true)
    expect(state.closedByProject[PROJECT] ?? []).toEqual([])
    expect(
      (await calls()).some(
        (call) => call.method === 'session/delete' && call.params?.sessionId === 'session_1',
      ),
    ).toBe(true)
    await expect(tabs.deleteClosed(PROJECT, 'nope')).rejects.toThrow()
  })
})
