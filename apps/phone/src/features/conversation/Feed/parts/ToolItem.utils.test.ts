import { it, expect, describe } from 'vitest'

import type { FeedItemWire } from '@agentic-workstation/remote-protocol/wire-types'

import { callWriting } from './ToolItem.utils'

const call = (over: Record<string, unknown>): FeedItemWire => ({
  id: 't1',
  kind: 'tool',
  name: 'Write',
  input: {},
  action: { kind: 'write', path: '', preview: [], lines: 0 },
  status: 'running',
  ...over,
})

describe('строка вызова, который модель пишет', () => {
  it('дописанный вызов - как всегда', () => {
    expect(callWriting(call({}), 'a.ts')).toEqual({ writing: false, note: null, lines: 0 })
  })

  it('цели ещё нет - подпись «пишется вызов», есть - строки файла', () => {
    expect(callWriting(call({ drafting: { lines: 0 } }), '')).toEqual({
      writing: true,
      note: 'call',
      lines: 0,
    })
    expect(callWriting(call({ drafting: { lines: 214 } }), 'a.ts')).toEqual({
      writing: true,
      note: null,
      lines: 214,
    })
  })

  it('агент - «пишется задание», пока модель за него не взялась', () => {
    const agent = call({
      name: 'Agent',
      drafting: { lines: 0 },
      action: { kind: 'agent', agent: '', description: '', prompt: '', workflow: false },
    })

    expect(callWriting(agent, '')).toMatchObject({ writing: true, note: 'task' })
  })
})
