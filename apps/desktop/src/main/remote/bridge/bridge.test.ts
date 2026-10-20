import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import type { Conversation, PendingRequest } from '@shared/claude'

import { conversation } from '../__fixtures__/conversation'
import type { CliMessage } from '../../claude/cli/cli-messages'
import { blankSeen, diffConversation } from './conversation-diff'
import { openProjectKey, recentProjectKey } from './inventory'
import { stamp, Journal, strandOf, PHONE_TAIL } from './journal'
import { ShellBridge } from './shell-bridge'
import { promptEcho } from './shell-messages'
import { StreamFold } from './stream-fold'

const permission: PendingRequest = {
  kind: 'permission',
  requestId: 'r1',
  toolUseId: 't1',
  toolName: 'Bash',
  input: { command: 'rm -rf build' },
  description: '',
  reason: '',
  alwaysKind: 'rule',
  mode: 'default',
}

const types = (messages: string[]) =>
  messages.map((message) => (JSON.parse(message) as { type: string }).type)

describe('журнал разговора', () => {
  it('номера растут, хвост после номера - то, что пришло позже', () => {
    const journal = new Journal()

    journal.append('{"type":"a"}', 1)
    journal.append('{"type":"b"}', 2)

    expect(journal.tail(1).entries.map((entry) => entry.json)).toEqual(['{"type":"b"}'])
    expect(stamp('{"type":"b"}', 2, 5)).toBe('{"seq":2,"at":5,"type":"b"}')
  })

  it('телефону - конец разговора и честное «обрезано», шаги субагента прорежены отдельно', () => {
    const journal = new Journal()

    for (let index = 0; index < 400; index += 1)
      journal.append(`{"type":"agent","n":${index}}`, index)
    for (let index = 0; index < 50; index += 1) {
      journal.append('{"type":"agent"}', index, { key: 'agent:x', kind: 'detail' })
    }

    const tail = journal.tail(0, PHONE_TAIL)

    expect(tail.truncated).toBe(true)
    expect(tail.entries.filter((entry) => !entry.strand)).toHaveLength(300)
    expect(tail.entries.filter((entry) => entry.strand)).toHaveLength(30)
  })

  it('отчёт флота заменяет прежние своей задачи; сброс помнит, чьи номера стёрты', () => {
    const journal = new Journal()
    const report = { key: 'task:1', kind: 'report' as const }

    journal.append('{"r":1}', 1, report)
    journal.append('{"r":2}', 2, report)
    expect(journal.tail(0).entries).toHaveLength(1)

    journal.reset()
    expect(journal.wiped(2)).toBe(true)
    expect(journal.append('{}', 3).seq).toBe(3)
  })

  it('нить - по задаче или по вызову субагента', () => {
    expect(
      strandOf({ type: 'system', subtype: 'task_progress', task_id: 'a', workflow_progress: [{}] }),
    ).toEqual({
      key: 'task:a',
      kind: 'report',
    })
    expect(strandOf({ type: 'assistant', parent_tool_use_id: 'tu' })).toEqual({
      key: 'agent:tu',
      kind: 'detail',
    })
    expect(strandOf({ type: 'assistant', parent_tool_use_id: null })).toBeNull()
  })
})

describe('перемены разговора словами панели ACC', () => {
  const diff = (
    meta: Conversation,
    held: PendingRequest[],
    previous = blankSeen(),
    quiet = false,
  ) => diffConversation({ wire: 'c1', previous, meta, held, decisions: new Map(), now: 100, quiet })

  it('ход пошёл и встал вопрос: статус, карточка разрешения и повод позвать', () => {
    const result = diff(conversation({ status: 'waiting', pending: permission }), [permission])

    expect(types(result.journal)).toEqual(['status', 'permission'])
    expect(JSON.parse(result.journal[1]!)).toMatchObject({
      id: 'r1',
      target: 'wants to run a command',
      command: 'rm -rf build',
    })
    expect(result.pushes).toEqual([{ reason: 'permission', target: 'wants to run a command' }])
    expect(result.seen.awaits).toBe('perm')
  })

  it('вопрос решён - карточка закрывается тем словом, каким решили', () => {
    const asked = diff(conversation({ status: 'waiting', pending: permission }), [permission]).seen
    const result = diffConversation({
      wire: 'c1',
      previous: asked,
      meta: conversation({ status: 'running' }),
      held: [],
      decisions: new Map([['r1', { kind: 'permission', outcome: 'once' }]]),
      now: 200,
      quiet: false,
    })

    expect(JSON.parse(result.journal[0]!)).toMatchObject({
      type: 'permissionResolved',
      id: 'r1',
      decision: 'once',
    })
  })

  it('первый взгляд не зовёт: это не новость', () => {
    expect(
      diff(
        conversation({ status: 'waiting', pending: permission }),
        [permission],
        blankSeen(),
        true,
      ).pushes,
    ).toEqual([])
  })
})

describe('мелочи протокола', () => {
  it('эхо сообщения с рабочего стола - текстом, с телефона - его кусками и id', () => {
    expect(JSON.parse(promptEcho('c1', { uuid: 'u', text: 'hi', steering: false }))).toMatchObject({
      tokens: [{ kind: 'text', value: 'hi' }],
    })
    expect(
      JSON.parse(
        promptEcho('c1', { uuid: 'u', text: 'hi', steering: false, id: 'm-1', tokens: [1] }),
      ),
    ).toMatchObject({
      id: 'm-1',
      tokens: [1],
    })
  })

  it('печатаемый ответ складывается из дельт и сбрасывается готовым блоком', () => {
    const fold = new StreamFold()
    const delta = {
      type: 'stream_event',
      event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hel' } },
    }

    expect(fold.accept(delta)).toBe(true)
    expect(fold.folded.text).toBe('Hel')
    expect(fold.accept({ type: 'assistant' })).toBe(false)
    expect(fold.isEmpty).toBe(true)
  })

  it('ключ проекта - хеш пути, путь наружу не уходит', () => {
    const key = openProjectKey('/Users/me/secret-project')

    expect(key).toMatch(/^p-[A-Za-z0-9_-]{22}$/)
    expect(key).not.toContain('secret')
    expect(recentProjectKey('/x')).toMatch(/^r-/)
  })
})

describe('мост: журнал разговора для телефона', () => {
  const fixture = join(__dirname, '../../claude/feed/__fixtures__/turn.ndjson')

  const bridgeOf = (held: () => PendingRequest[], metaOf: () => Conversation) => {
    const delivered: string[] = []
    const pushes: string[] = []
    const bridge = new ShellBridge(
      { conversations: () => [metaOf()], held },
      {
        deliver: (_id, messages) => delivered.push(...messages),
        inventoryChanged: () => undefined,
        push: (_id, reason) => pushes.push(reason),
      },
    )

    return { bridge, delivered, pushes }
  }

  it('догонка - в скобках restoreStarted/Finished, с эхом сообщения и потоком CLI внутри', async () => {
    let meta = conversation({ title: '', titleSource: 'default' })
    const { bridge, delivered } = bridgeOf(
      () => [],
      () => meta,
    )

    bridge.onChange()
    meta = conversation({ title: '', titleSource: 'default', status: 'running' })
    bridge.onChange()
    bridge.onFeedPatch({
      conversationId: 'c1',
      upserts: [
        {
          kind: 'user',
          id: 'u1',
          parentToolUseId: null,
          text: 'Hi',
          time: Date.now(),
          images: [],
          steering: false,
        },
      ],
    })

    for (const line of readFileSync(fixture, 'utf8').split('\n').filter(Boolean)) {
      bridge.onCli('c1', JSON.parse(line) as CliMessage)
    }

    const batch = (await bridge.catchUp('c1', 0)).map(
      (message) => JSON.parse(message) as { type: string },
    )
    const inner = batch.slice(
      1,
      batch.findIndex((message) => message.type === 'restoreFinished'),
    )

    expect(batch[0]).toMatchObject({ type: 'restoreStarted', sessionId: 'c1', from: 0 })
    expect(inner.map((message) => message.type).slice(0, 2)).toEqual(['status', 'promptEcho'])
    expect(inner.some((message) => message.type === 'agent')).toBe(true)
    // Дельты печатаемого ответа живут только живьём: в журнале их нет.
    expect(inner.some((message) => JSON.stringify(message).includes('"stream_event"'))).toBe(false)
    expect(delivered.some((message) => message.includes('"stream_event"'))).toBe(true)
  })

  it('разговор с телефона зовётся его именем везде', () => {
    const meta = conversation()
    const { bridge } = bridgeOf(
      () => [],
      () => meta,
    )

    bridge.alias('c1', 'phone-tab')
    expect(bridge.wireOf('c1')).toBe('phone-tab')
    expect(bridge.conversationOf('phone-tab')).toBe('c1')
    expect(bridge.conversationOf('nobody')).toBeNull()
  })
})
