import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import type { ToolFeedItem } from '@shared/conversation-feed'

import type { CliMessage } from '../cli/cli-messages'
import { FeedBuilder } from './feed-builder'

/**
 * Настоящая запись CLI 2.1.331 в режиме Auto: агент и два его продолжения. Каждый отчёт агент
 * сдаёт вызовом SubagentHandback, родителю он приходит сообщением, а уведомление о задаче несёт
 * его в handback_report, summary же лишь отсылает к сообщению.
 */
const lines = readFileSync(join(import.meta.dirname, '__fixtures__/agent-handback.ndjson'), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as CliMessage)

const AGENT_ID = 'toolu_01AN6d5Fpb1WP9WP477FghmQ'

const card = (builder: FeedBuilder, id: string) =>
  builder.items.find((item): item is ToolFeedItem => item.kind === 'tool' && item.id === id)

const call = (id: string, name: string, input: Record<string, unknown> = {}): CliMessage => ({
  type: 'assistant',
  message: { id: `m-${id}`, content: [{ type: 'tool_use', id, name, input }] },
})

const result = (id: string, text: string): CliMessage => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: id, content: text }] },
})

const notification = (toolUseId: string, summary: string, report: string): CliMessage => ({
  type: 'user',
  message: {
    content:
      `<task-notification><task-id>ag-1</task-id><tool-use-id>${toolUseId}</tool-use-id>` +
      `<status>completed</status><summary>${summary}</summary>` +
      `<result>${report}</result></task-notification>`,
  },
})

/** Агент из транскрипта: вызов и подтверждение запуска в фон с его agentId. */
const launched = (builder: FeedBuilder) => {
  builder.apply(call('a1', 'Agent', { description: 'Fix clustering' }), true)
  builder.apply(
    result('a1', 'Async agent launched successfully.\nagentId: ag-1 (internal ID)'),
    true,
  )
}

describe('отчёт агента в карточке', () => {
  it('режим Auto вживую: итог карточки - отчёт из handback_report, а не отсылка к сообщению', () => {
    const builder = new FeedBuilder()

    for (const line of lines) {
      if (line.type === 'result') builder.finishTurn(line, false)
      else builder.apply(line)
    }

    expect(card(builder, AGENT_ID)).toMatchObject({
      status: 'done',
      result: { text: 'DONE-3' },
      task: { outcome: 'completed', summary: 'DONE-3' },
    })
  })

  it('из транскрипта: отчёт агента - <result> уведомления, а не «Agent … finished»', () => {
    const builder = new FeedBuilder()

    launched(builder)
    builder.apply(notification('a1', 'Agent "Fix clustering" finished', 'Bots spread out'), true)
    builder.finishReplay()

    expect(card(builder, 'a1')).toMatchObject({
      status: 'done',
      result: { text: 'Bots spread out' },
    })
  })

  it('из транскрипта, режим Auto: отчёт - служебной строкой, уведомление вдогонку его не затирает', () => {
    const builder = new FeedBuilder()
    const handback = (report: string): CliMessage => ({
      type: 'user',
      isMeta: true,
      message: { content: `Another Claude session sent a message: ${report}` },
      origin: { kind: 'peer', senderTaskId: 'ag-1', handback: true, handbackReportText: report },
    })

    launched(builder)
    builder.apply(handback('DONE-1'), true)
    builder.apply(handback('DONE-2'), true)
    builder.apply(
      notification('a1', 'Agent finished', 'Report was delivered to you as a message'),
      true,
    )
    builder.finishReplay()

    expect(card(builder, 'a1')).toMatchObject({ status: 'done', result: { text: 'DONE-2' } })
    // Служебная строка - не слова человека.
    expect(builder.items.filter((item) => item.kind === 'user')).toHaveLength(0)
  })
})
