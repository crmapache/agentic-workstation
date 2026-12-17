import { it, expect, describe } from 'vitest'

import type { ToolFeedItem } from '@shared/conversation-feed'

import type { CliMessage } from '../cli/cli-messages'
import { FeedBuilder } from './feed-builder'

/*
 * Вызов, который модель ещё пишет (ADR 0225, 0226). Порядок событий - как в настоящем потоке
 * (`__fixtures__/turn.ndjson`): начало блока, куски входа, готовое сообщение, закрытие блока.
 */

const stream = (event: Record<string, unknown>): CliMessage => ({
  type: 'stream_event',
  event,
  parent_tool_use_id: null,
})

const chunk = (partial: string) =>
  stream({
    type: 'content_block_delta',
    index: 0,
    delta: { type: 'input_json_delta', partial_json: partial },
  })

const INPUT = {
  description: 'Remove Cyrillic YouTube likes batch 2',
  subagent_type: 'general-purpose',
  run_in_background: true,
  prompt: 'You are removing the user’s YouTube likes.',
}

/** Лента с вызовом name, который поток только начал; часы - в руках теста. */
const startCall = (name: string) => {
  const clock = { now: 1_000_000 }
  const builder = new FeedBuilder(undefined, () => clock.now)

  builder.apply(stream({ type: 'message_start', message: { id: 'm1' } }))
  builder.apply(
    stream({
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'tool_use', id: 'toolu_a', name, input: {} },
    }),
  )

  const call = () => builder.items.find((item): item is ToolFeedItem => item.kind === 'tool')

  return { builder, clock, call }
}

describe('вызов, который модель пишет', () => {
  it('встаёт сразу, пишется, и строка агента растёт по мере записи', () => {
    const { builder, call } = startCall('Agent')

    expect(call()).toMatchObject({ drafting: { lines: 0 }, status: 'running' })
    expect(call()?.action).toMatchObject({ kind: 'agent', agent: '', description: '' })

    builder.apply(chunk('{"description": "Remove Cyrillic YouTube likes batch 2", "subagent_'))

    expect(call()?.action).toMatchObject({
      agent: '',
      description: 'Remove Cyrillic YouTube likes batch 2',
      prompt: '',
    })

    builder.apply(chunk('type": "general-purpose", "run_in_background": true, "prompt": "You are'))

    expect(call()?.action).toMatchObject({ agent: 'general-purpose', prompt: 'You are' })
    expect(call()?.drafting).toEqual({ lines: 0 })
  })

  it('готовое сообщение дописывает вызов, и время агента идёт с этой минуты', () => {
    const { builder, clock, call } = startCall('Agent')

    builder.apply(chunk(JSON.stringify(INPUT).slice(0, 40)))
    clock.now += 11_500
    builder.apply({
      type: 'assistant',
      message: {
        id: 'm1',
        content: [{ type: 'tool_use', id: 'toolu_a', name: 'Agent', input: INPUT }],
      },
    })
    builder.apply(stream({ type: 'content_block_stop', index: 0 }))

    expect(call()).not.toHaveProperty('drafting')
    expect(call()?.startedAt).toBe(1_011_500)
    expect(call()?.action).toMatchObject({ prompt: INPUT.prompt, agent: 'general-purpose' })
  })

  it('без типа в дописанном вызове - general-purpose, пока пишется - пусто', () => {
    const { builder, call } = startCall('Agent')
    const input = { description: 'Find it', prompt: 'Look around' }

    builder.apply(chunk(JSON.stringify(input)))

    expect(call()?.action).toMatchObject({ agent: '', prompt: 'Look around' })

    builder.apply({
      type: 'assistant',
      message: { id: 'm1', content: [{ type: 'tool_use', id: 'toolu_a', name: 'Agent', input }] },
    })

    expect(call()?.action).toMatchObject({ agent: 'general-purpose' })
  })

  it('у записи файла - путь, когда дописан, и строки файла на глазах, но не само тело', () => {
    const { builder, clock, call } = startCall('Write')

    builder.apply(chunk('{"file_path": "/tmp/a.t'))

    expect(call()).toMatchObject({ drafting: { lines: 0 }, input: {}, action: { path: '' } })

    builder.apply(chunk('xt", "content": "one\\ntwo\\nth'))

    expect(call()).toMatchObject({
      drafting: { lines: 3 },
      input: { file_path: '/tmp/a.txt' },
      action: { kind: 'write', path: '/tmp/a.txt' },
    })
    expect(call()?.input).not.toHaveProperty('content')

    clock.now += 50_000
    builder.apply({
      type: 'assistant',
      message: {
        id: 'm1',
        content: [
          {
            type: 'tool_use',
            id: 'toolu_a',
            name: 'Write',
            input: { file_path: '/tmp/a.txt', content: 'one\ntwo\nthree\n' },
          },
        ],
      },
    })

    expect(call()).not.toHaveProperty('drafting')
    expect(call()).toMatchObject({ startedAt: 1_050_000, action: { kind: 'write', lines: 3 } })
  })

  it('у команды - первая строка, как только она дописана', () => {
    const { builder, call } = startCall('Bash')

    builder.apply(chunk('{"command": "cd /repo && cat > a.ts'))

    expect(call()?.action).toMatchObject({ kind: 'command', command: '' })

    builder.apply(chunk(" <<'EOF'\\nimport x"))

    expect(call()?.action).toMatchObject({ command: "cd /repo && cat > a.ts <<'EOF'" })
  })

  it('ход оборвался посреди записи - вызов закрыт и больше не пишется', () => {
    const { builder, call } = startCall('Agent')

    builder.apply(chunk('{"description": "Remove'))
    builder.closeTurnWithoutResult(true)

    expect(call()).not.toHaveProperty('drafting')
    expect(call()?.status).toBe('interrupted')
  })
})
