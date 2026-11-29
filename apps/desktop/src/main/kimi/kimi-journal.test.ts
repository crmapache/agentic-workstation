import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import type { AcpOwnEvent } from '../acp/acp-follow'
import { KimiJournal } from './kimi-journal'

/**
 * Настоящий журнал Kimi 2.7 (обезличен, тексты короче): задача потерялась с процессом, ход клиента
 * с упавшей фоновой задачей, свой ход Kimi по её отчёту, сообщение человека, которое Kimi держал в
 * очереди, пока был занят.
 */
const LINES = readFileSync(join(__dirname, '__fixtures__', 'kimi-own-turns.jsonl'), 'utf8')
  .trim()
  .split('\n')

/** Номер строки записи ходa: turn.prompt с этим turnId. */
const promptLine = (turnId: number) =>
  LINES.findIndex((line) => line.includes('"turn.prompt"') && line.includes(`"turnId":${turnId},`))

const setup = () => {
  const events: AcpOwnEvent[] = []
  const journal = new KimiJournal((event) => events.push(event))

  return {
    events,
    journal,
    feed: (from: number, to: number) => LINES.slice(from, to).forEach((line) => journal.line(line)),
  }
}

const kinds = (events: readonly AcpOwnEvent[]) =>
  events.map((event) => (event.kind === 'update' ? event.update.sessionUpdate : event.kind))

describe('журнал Kimi: свои ходы мимо ACP', () => {
  it('задача, потерянная с процессом: ход с отчётом без работы, задач больше нет', () => {
    const { events, feed } = setup()

    feed(0, promptLine(5))

    expect(events.slice(0, 4)).toEqual([
      { kind: 'background', tasks: [{ id: expect.any(String) as string, kind: 'process' }] },
      { kind: 'background', tasks: [] },
      {
        kind: 'turnStarted',
        report: { status: 'lost', what: 'Asset studio on localhost:3028' },
        person: false,
      },
      { kind: 'turnEnded', stopReason: 'end_turn', error: '' },
    ])
    expect(events.at(-1)).toEqual({
      kind: 'background',
      tasks: [{ id: expect.any(String) as string, kind: 'process' }],
    })
  })

  it('ход клиента журнал пропускает, события за его время отдаются после ответа', () => {
    const { events, journal, feed } = setup()

    feed(0, promptLine(5))
    events.length = 0
    journal.prompting()
    feed(promptLine(5), promptLine(6))

    expect(events).toEqual([])
    expect(journal.prompted()).toBe(false)

    journal.release()

    // Задача кончилась посреди хода клиента: её отчёт Kimi вложил в этот же ход.
    expect(events).toEqual([{ kind: 'background', tasks: [] }])
  })

  it('свой ход Kimi по отчёту задачи - в обновления ACP, как вживую', () => {
    const { events, journal, feed } = setup()

    journal.prompting()
    feed(0, promptLine(6))
    journal.prompted()
    journal.release()
    events.length = 0
    feed(promptLine(6), promptLine(7))

    expect(events[0]).toEqual({
      kind: 'turnStarted',
      report: { status: 'failed', what: 'Final UI run of the studio' },
      person: false,
    })
    expect(kinds(events)).toEqual([
      'turnStarted',
      'agent_thought_chunk',
      'tool_call',
      'tool_call',
      'tool_call_update',
      'tool_call_update',
      'agent_thought_chunk',
      'agent_message_chunk',
      'turnEnded',
    ])
    expect(events[2]).toMatchObject({
      update: {
        toolCallId: '6:tool_fnffbO07Me75cppDaZnRvqWp',
        title: 'mcp__browser-chrome__evaluate',
      },
    })
    expect(events[4]).toMatchObject({
      update: { status: 'completed', content: [{ content: { text: 'Output 5.' } }] },
    })
  })

  it('сообщение, ушедшее, пока Kimi занят своим ходом, встаёт к нему в очередь', () => {
    const { events, journal, feed } = setup()
    const queuedAt = promptLine(6) + 3

    feed(0, queuedAt)
    journal.prompting()

    expect(journal.prompted()).toBe(true)

    journal.release()
    events.length = 0
    feed(queuedAt, LINES.length)

    const started = events.filter((event) => event.kind === 'turnStarted')

    // Ход по сообщению человека - свой ход Kimi без отчёта.
    expect(started).toEqual([{ kind: 'turnStarted', report: null, person: true }])
    expect(events.filter((event) => event.kind === 'turnEnded')).toHaveLength(2)
  })

  it('правка - с диффом из показа, список задач - планом', () => {
    const { events, journal, feed } = setup()

    journal.prompting()
    feed(0, promptLine(6))
    journal.prompted()
    journal.release()
    events.length = 0
    feed(promptLine(7), LINES.length)

    const updates = events.flatMap((event) => (event.kind === 'update' ? [event.update] : []))
    const edit = updates.find((one) => one.sessionUpdate === 'tool_call' && one.title === 'Edit')
    const plan = updates.find((one) => one.sessionUpdate === 'plan')

    expect(edit).toMatchObject({ kind: 'edit' })
    expect(edit?.sessionUpdate === 'tool_call' && edit.content?.[0]).toEqual({
      type: 'diff',
      path: '/Users/dev/project/src/studio/main.ts',
      oldText: 'old line\n',
      newText: 'new line\n',
    })
    expect(edit?.sessionUpdate === 'tool_call' && edit.locations?.[0]?.path).toMatch(
      /^\/Users\/dev\//,
    )
    expect(plan?.sessionUpdate === 'plan' && plan.entries.map((entry) => entry.status)).toEqual([
      'completed',
      'completed',
      'completed',
      'completed',
    ])
  })

  it('сбой своего хода - словами сервера; битые и чужие строки - мимо, пробелы - не помеха', () => {
    const { events, journal } = setup()

    journal.line(
      '{"type":"turn.prompt","agentId":"main","input":[],"origin":{"kind":"system_trigger"},"turnId":9,"trigger":"continue"}',
    )
    journal.line(
      '{"type":"context.append_loop_event","agentId":"sub","event":{"type":"content.part","turnId":"9","part":{"type":"text","text":"Sub."}}}',
    )
    journal.line('{"type":"turn.ended","agentId":"main","turnId"')
    // Запись с пробелами (сохранена не самим Kimi) не пропадает.
    journal.line(
      '{"type": "context.append_loop_event", "agentId": "main", "event": {"type": "content.part", "turnId": "9", "part": {"type": "text", "text": "Spaced."}}}',
    )
    journal.line(
      '{"type":"turn.ended","agentId":"main","turnId":9,"reason":"failed","error":{"message":"You have reached your 5-hour usage limit."}}',
    )

    expect(events).toEqual([
      { kind: 'turnStarted', report: null, person: false },
      {
        kind: 'update',
        update: {
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text: 'Spaced.' },
        },
      },
      {
        kind: 'turnEnded',
        stopReason: 'end_turn',
        error: 'You have reached your 5-hour usage limit.',
      },
    ])
  })
})

/** Вопрос разрешения в журнале Kimi 2.7 (форма - из журнала сессии владельца, 2026-11-29). */
const approvalLine = (toolCallId: string, toolName: string, display: Record<string, unknown>) =>
  JSON.stringify({
    type: 'interaction.request',
    agentId: 'main',
    id: `approval_${toolCallId}`,
    kind: 'approval',
    toolCallId,
    request: { turnId: 0, toolCallId, toolName, action: 'Creating a goal', display },
  })

describe('журнал Kimi: о чём вопрос разрешения', () => {
  it('цель - её текст и критерий, правка - дифф, вход MCP - как есть; ответ вопрос забывает', () => {
    const { journal } = setup()
    const goal = { objective: 'Finish the A3 trainer', completionCriterion: '120 questions work' }

    journal.line(approvalLine('tool_goal', 'CreateGoal', { kind: 'goal_start', ...goal }))
    journal.line(
      approvalLine('tool_edit', 'Edit', {
        kind: 'diff',
        path: '/p/a.txt',
        before: 'a',
        after: 'b',
      }),
    )
    journal.line(
      approvalLine('tool_mcp', 'mcp__notion__search', {
        kind: 'generic',
        summary: 'Approve mcp__notion__search',
        detail: { query: 'roadmap' },
      }),
    )

    expect(journal.approval('0:tool_goal')).toMatchObject({
      title: 'CreateGoal',
      kind: 'other',
      rawInput: goal,
    })
    expect(journal.approval('0:tool_edit')).toMatchObject({
      kind: 'edit',
      rawInput: { path: '/p/a.txt' },
      locations: [{ path: '/p/a.txt' }],
      content: [{ type: 'diff', path: '/p/a.txt', oldText: 'a', newText: 'b' }, expect.anything()],
    })
    expect(journal.approval('0:tool_mcp')).toMatchObject({ rawInput: { query: 'roadmap' } })

    journal.line(
      JSON.stringify({
        type: 'interaction.resolved',
        agentId: 'main',
        id: 'approval_tool_goal',
        response: { decision: 'approved' },
      }),
    )

    expect(journal.approval('0:tool_goal')).toBeNull()
    expect(journal.approval('0:tool_edit')).not.toBeNull()
  })
})
