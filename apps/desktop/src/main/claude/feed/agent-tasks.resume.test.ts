import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import type { ToolFeedItem } from '@shared/conversation-feed'

import type { CliMessage } from '../cli/cli-messages'
import { FeedBuilder } from './feed-builder'

/**
 * Настоящая запись CLI 2.1.331: агент в фоне отвечает и кончается, модель продолжает его
 * сообщением (SendMessage). Второй запуск - task_started с прежним task_id и tool_use_id
 * вызова SendMessage; строки агента идут с tool_use_id первого запуска.
 */
const lines = readFileSync(join(import.meta.dirname, '__fixtures__/agent-resume.ndjson'), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as CliMessage)

const AGENT_ID = 'toolu_01Un4yQtEzMircEP615zi8Yp'
const SEND_ID = 'toolu_01YXcM9Btrne4JjcXjAojpgZ'
const TASK_ID = 'aadd32e19fb91be02'

/** Строки до второго запуска агента и до его конца. */
const upTo = (subtype: string, toolUseId: string) =>
  lines.slice(
    0,
    lines.findIndex((line) => line.subtype === subtype && line['tool_use_id'] === toolUseId) + 1,
  )

/** Строки - как их разобрал бы разговор: итог хода - через finishTurn, как у process-router. */
const feed = (builder: FeedBuilder, messages: readonly CliMessage[]) => {
  for (const message of messages) {
    if (message.type === 'result') builder.finishTurn(message, false)
    else builder.apply(message)
  }
}

const tools = (builder: FeedBuilder) =>
  builder.items.filter((item): item is ToolFeedItem => item.kind === 'tool')

const agentCard = (builder: FeedBuilder, id = AGENT_ID) => tools(builder).find((t) => t.id === id)

const system = (subtype: string, fields: Record<string, unknown>): CliMessage => ({
  type: 'system',
  subtype,
  ...fields,
})

const call = (id: string, name: string, input: Record<string, unknown> = {}): CliMessage => ({
  type: 'assistant',
  message: { id: `m-${id}`, content: [{ type: 'tool_use', id, name, input }] },
})

const result = (id: string, text: string): CliMessage => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: id, content: text }] },
})

/** Модель продолжает агента сообщением: вызов SendMessage и запуск задачи с прежним task_id. */
const resume = (builder: FeedBuilder, sendId: string, taskId: string) => {
  builder.apply(call(sendId, 'SendMessage', { to: taskId, message: 'Go on' }))
  builder.apply(
    system('task_started', {
      task_id: taskId,
      tool_use_id: sendId,
      description: 'probe one',
      task_type: 'local_agent',
      is_backgrounded: true,
    }),
  )
}

describe('агент, продолженный сообщением', () => {
  it('снова идёт в своей карточке и держит работу разговора, пока не отчитается', () => {
    const builder = new FeedBuilder()

    feed(builder, upTo('task_started', SEND_ID))

    expect(agentCard(builder)).toMatchObject({
      status: 'running',
      endedAt: 0,
      closedReason: null,
      task: { taskId: TASK_ID, kind: 'agent', background: true, outcome: null },
    })
    // Отдельной карточки под task_id нет: это тот же агент.
    expect(tools(builder).filter((tool) => tool.name === 'Agent')).toHaveLength(1)
    expect(builder.hasBackgroundWork).toBe(true)

    feed(builder, lines.slice(upTo('task_started', SEND_ID).length))

    expect(agentCard(builder)).toMatchObject({
      status: 'done',
      result: { text: 'TWO' },
      task: { outcome: 'completed', summary: 'TWO' },
    })
    expect(builder.hasBackgroundWork).toBe(false)
    // Ответ второго запуска - в журнале той же карточки.
    expect(
      builder.items.filter(
        (item) => item.parentToolUseId === AGENT_ID && item.kind === 'assistant',
      ),
    ).toHaveLength(2)
  })

  it('каждое следующее продолжение снова оживляет карточку', () => {
    const builder = new FeedBuilder()

    feed(builder, lines)
    resume(builder, 'send-2', TASK_ID)

    expect(agentCard(builder)).toMatchObject({ status: 'running' })
    expect(builder.hasBackgroundWork).toBe(true)

    builder.apply(
      system('task_notification', {
        task_id: TASK_ID,
        tool_use_id: 'send-2',
        status: 'completed',
        summary: 'THREE',
      }),
    )

    expect(agentCard(builder)).toMatchObject({ status: 'done', result: { text: 'THREE' } })
    expect(builder.hasBackgroundWork).toBe(false)
  })

  it('после перезапуска процесса агент, продолженный заново, снова в работе', () => {
    const builder = new FeedBuilder()

    feed(builder, upTo('task_started', SEND_ID))
    builder.abortBackground('restarted')

    expect(agentCard(builder)).toMatchObject({ status: 'interrupted', closedReason: 'restarted' })

    resume(builder, 'send-2', TASK_ID)

    expect(agentCard(builder)).toMatchObject({ status: 'running', closedReason: null })
    expect(builder.hasBackgroundWork).toBe(true)
  })

  it('агент из ленты транскрипта находится по agentId из ответа о запуске', () => {
    const builder = new FeedBuilder()

    builder.apply(call('a1', 'Agent', { description: 'Fix clustering' }), true)
    builder.apply(
      result('a1', 'Async agent launched successfully.\nagentId: ac984a70cf4ce9765 (internal ID)'),
      true,
    )
    builder.finishReplay()
    resume(builder, 'send-1', 'ac984a70cf4ce9765')

    expect(agentCard(builder, 'a1')).toMatchObject({
      status: 'running',
      task: { taskId: 'ac984a70cf4ce9765', background: true },
    })
    expect(tools(builder).filter((tool) => tool.name === 'Agent')).toHaveLength(1)
    expect(builder.hasBackgroundWork).toBe(true)
  })

  it('агент без карточки в ленте встаёт своей, и следующее продолжение оживляет её же', () => {
    const builder = new FeedBuilder()

    resume(builder, 'send-1', 'lost-agent')

    expect(agentCard(builder, 'lost-agent')).toMatchObject({ name: 'Agent', status: 'running' })

    builder.apply(system('task_notification', { task_id: 'lost-agent', status: 'completed' }))
    resume(builder, 'send-2', 'lost-agent')

    expect(agentCard(builder, 'lost-agent')).toMatchObject({ status: 'running' })
    expect(builder.hasBackgroundWork).toBe(true)
  })
})
