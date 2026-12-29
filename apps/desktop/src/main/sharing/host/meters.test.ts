import { it, expect, describe } from 'vitest'

import type { ShareUsage } from '@shared/sharing'

import { AcpMeter } from './acp-meter'
import { ClaudeMeter } from './claude-meter'

const sum = (spent: (ShareUsage | null)[]) =>
  spent.reduce<ShareUsage>(
    (all, one) => ({
      turns: all.turns + (one?.turns ?? 0),
      tokens: all.tokens + (one?.tokens ?? 0),
    }),
    { turns: 0, tokens: 0 },
  )

describe('счёт Claude Code', () => {
  const start = {
    type: 'stream_event',
    event: {
      type: 'message_start',
      message: { usage: { input_tokens: 10, cache_creation_input_tokens: 90, output_tokens: 1 } },
    },
  }
  const delta = {
    type: 'stream_event',
    event: { type: 'message_delta', usage: { output_tokens: 40 } },
  }

  it('каждый ответ модели - в счёт сразу, итог добавляет только недосчитанное', () => {
    const meter = new ClaudeMeter()
    const during = [start, delta].map((line) => meter.read(line))
    const end = meter.read({
      type: 'result',
      usage: { input_tokens: 10, cache_creation_input_tokens: 90, output_tokens: 60 },
    })

    expect(sum(during)).toEqual({ turns: 0, tokens: 140 })
    expect(sum([...during, end])).toEqual({ turns: 1, tokens: 160 })
    // Рукопожатие продолженной сессии - не ответ.
    expect(meter.read({ type: 'result', usage: {} })).toBeNull()
  })

  it('вопрос сбоку - не ход, но расход', () => {
    const spent = new ClaudeMeter().read({
      type: 'control_response',
      response: { response: { response: 'x'.repeat(400) } },
    })

    expect(spent).toEqual({ turns: 0, tokens: 100 })
  })
})

describe('счёт агента ACP', () => {
  const chunk = (text: string) => ({
    method: 'session/update',
    params: { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } },
  })

  it('без точного расхода считает слова, а не служебное; длинный ход - по ходу дела', () => {
    const meter = new AcpMeter()

    meter.asked({ method: 'session/prompt', params: { prompt: [{ type: 'text', text: 'abcd' }] } })

    const menu = meter.read({
      method: 'session/update',
      params: {
        update: { sessionUpdate: 'available_commands_update', text: 'y'.repeat(90_000) },
      },
    })
    const long = meter.read(chunk('x'.repeat(12_000)))
    const end = meter.read({ id: 1, result: { stopReason: 'end_turn' } })

    expect(menu).toBeNull()
    expect(long).toEqual({ turns: 0, tokens: 3001 })
    expect(sum([long, end])).toEqual({ turns: 1, tokens: 3001 })
  })

  it('назвал расход сам - он и в счёте, с размышлениями', () => {
    expect(
      new AcpMeter().read({
        id: 1,
        result: {
          stopReason: 'end_turn',
          usage: { inputTokens: 100, outputTokens: 20, thoughtTokens: 30, cachedReadTokens: 999 },
        },
      }),
    ).toEqual({ turns: 1, tokens: 150 })
  })
})
