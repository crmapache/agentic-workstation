import { it, vi, expect, describe } from 'vitest'

import type { GuestHooks } from '../harness/guest-hooks'
import type { LineEvents } from '../../process/line-transport'
import { HookedLines } from './hooked-lines'

const nothing = { refusal: null, context: '', input: null }

const setUp = (hooks: Record<string, unknown>, events: string[]) => {
  const written: Record<string, unknown>[] = []
  const shown: Record<string, unknown>[] = []
  let inner: LineEvents | null = null
  const lines = new HookedLines(
    {
      isAlive: true,
      isStopping: false,
      stderr: '',
      listen: (next: LineEvents) => (inner = next),
      write: (text: string) => written.push(JSON.parse(text) as Record<string, unknown>),
      stop: () => Promise.resolve(),
      kill: () => undefined,
    },
    {
      hooks: {
        has: (event: string) => events.includes(event),
        onStart: () => Promise.resolve(nothing),
        onPrompt: () => Promise.resolve(nothing),
        onStop: () => Promise.resolve(nothing),
        ...hooks,
      } as unknown as GuestHooks,
      commands: new Set(['ship']),
      isResumed: false,
    },
  )

  lines.listen({
    onLine: (line) => shown.push(JSON.parse(line) as Record<string, unknown>),
    onExit: () => undefined,
  })

  return {
    written,
    shown,
    say: (text: string, uuid = 'u1') =>
      lines.write(
        JSON.stringify({
          type: 'user',
          uuid,
          session_id: 's',
          message: { content: [{ type: 'text', text }] },
        }),
      ),
    write: (message: object) => lines.write(JSON.stringify(message)),
    host: (message: object) => inner?.onLine(JSON.stringify(message)),
  }
}

const result = (text: string, more: object = {}) => ({
  type: 'result',
  result: text,
  num_turns: 1,
  session_id: 's',
  ...more,
})

const mark = (uuid: string, state: string) => ({
  type: 'command_lifecycle',
  command_uuid: uuid,
  state,
})

describe('хуки вокруг разговора', () => {
  it('без хуков строки идут сразу и как есть', () => {
    const { say, host, written, shown } = setUp({}, [])

    say('hi')
    host(result('done'))
    expect(written).toHaveLength(1)
    expect(shown).toEqual([result('done')])
  })

  it('слова хуков едут с сообщением, SessionStart - один раз и снова после /clear', async () => {
    const onStart = vi.fn((source: string) =>
      Promise.resolve({ ...nothing, context: `from ${source}` }),
    )
    const { say, host, written, write } = setUp(
      {
        onStart,
        onPrompt: (text: string) => Promise.resolve({ ...nothing, context: `about ${text}` }),
      },
      ['SessionStart', 'UserPromptSubmit'],
    )

    say('one')
    write({ type: 'control_request' })
    await vi.waitFor(() => expect(written).toHaveLength(2))
    expect(JSON.stringify(written[0])).toMatch(/from startup.*about one/)
    expect(written[1]).toEqual({ type: 'control_request' })

    host(result('done'))
    host({ type: 'conversation_reset' })
    say('two', 'u2')
    await vi.waitFor(() => expect(written).toHaveLength(3))
    expect(onStart.mock.calls.map(([source]) => source)).toEqual(['startup', 'clear'])
  })

  it('команда скилла со словами хука остаётся одним блоком, своя команда агента - без них', async () => {
    const { say, written } = setUp(
      { onPrompt: () => Promise.resolve({ ...nothing, context: 'otter' }) },
      ['UserPromptSubmit'],
    )

    say('/ship now')
    say('/compact', 'u2')
    await vi.waitFor(() => expect(written).toHaveLength(2))

    const texts = written.map((line) =>
      (line['message'] as { content: { text: string }[] }).content.map((one) => one.text),
    )

    expect(texts[0]).toHaveLength(1)
    expect(texts[0]?.[0]).toMatch(/^\/ship now\n[^]*otter/)
    expect(texts[1]).toEqual(['/compact'])
  })

  it('запрет сообщения кончает ход, запрет уточнения - нет; названия по запрещённому не просят', async () => {
    const answers = [
      { ...nothing, refusal: 'not on Friday' },
      nothing,
      { ...nothing, refusal: 'no' },
    ]
    const { say, write, host, written, shown } = setUp(
      { onPrompt: () => Promise.resolve(answers.shift() ?? nothing) },
      ['UserPromptSubmit'],
    )

    say('deploy')
    write({
      type: 'control_request',
      request_id: 't',
      request: { subtype: 'generate_session_title', description: 'deploy' },
    })
    await vi.waitFor(() => expect(shown).toHaveLength(2))
    expect(shown[0]).toMatchObject({ type: 'result', is_error: true, result: 'not on Friday' })
    expect(shown[1]).toMatchObject({ type: 'control_response', response: { subtype: 'error' } })
    expect(written).toEqual([])

    say('work', 'u2')
    say('and more', 'u3')
    await vi.waitFor(() => expect(shown).toHaveLength(3))
    expect(shown[2]).toMatchObject({ type: 'system', text: 'no' })
    host(result('done'))
    expect(shown.at(-1)).toMatchObject({ result: 'done' })
  })

  it('Stop продолжает ход: лента видит один ход и один конец, отметки CLI его не рвут', async () => {
    const answers = [{ ...nothing, refusal: 'tests are red' }, nothing]
    const { say, host, written, shown } = setUp(
      { onStop: () => Promise.resolve(answers.shift() ?? nothing) },
      ['Stop'],
    )

    say('work')
    host(mark('u1', 'started'))
    host(result('first'))
    host(mark('u1', 'completed'))
    await vi.waitFor(() => expect(written).toHaveLength(2))
    expect(JSON.stringify(written[1])).toContain('tests are red')

    const next = String(written[1]?.['uuid'])

    host(mark(next, 'completed'))
    host(result('second', { user_message_uuid: next }))
    await vi.waitFor(() => expect(shown.at(-1)).toMatchObject({ type: 'command_lifecycle' }))
    expect(shown).toEqual([
      mark('u1', 'started'),
      result('second', { user_message_uuid: 'u1' }),
      mark('u1', 'completed'),
    ])
  })

  it('пустой итог и ошибка хук Stop не зовут', () => {
    const onStop = vi.fn()
    const { host, shown } = setUp({ onStop }, ['Stop'])

    host({ type: 'result', num_turns: 0 })
    host(result('limit', { is_error: true }))
    expect(shown).toHaveLength(2)
    expect(onStop).not.toHaveBeenCalled()
  })
})
