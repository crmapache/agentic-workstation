import { it, vi, expect, describe } from 'vitest'

import type { PermissionMode } from '@shared/conversation'

import { HandsGate } from '../hands/hands-gate'
import type { LineEvents, LineTransport } from '../../process/line-transport'
import { ClaudeLines } from './claude-lines'

const OWN = '11111111-1111-4111-8111-111111111111'

const OTHER = '22222222-2222-4222-8222-222222222222'

const setUp = (mode: PermissionMode = 'default') => {
  const written: string[] = []
  const shown: Record<string, unknown>[] = []
  let events: LineEvents | null = null
  const inner = {
    isAlive: true,
    isStopping: false,
    stderr: '',
    listen: (next: LineEvents) => (events = next),
    write: (text: string) => written.push(text),
    stop: () => Promise.resolve(),
    kill: () => undefined,
  } as unknown as LineTransport
  const gate = new HandsGate({ projectPath: '/project', mode: () => mode, readable: [] })
  const keep = vi.fn()
  const lines = new ClaudeLines(inner, {
    gate,
    mode: () => mode,
    projectPath: '/project',
    commands: new Set(['ship']),
    sessionId: OWN,
    isTaken: (id) => id === OTHER,
    journal: { keep, done: () => Promise.resolve() },
  })

  lines.listen({
    onLine: (line) => shown.push(JSON.parse(line) as Record<string, unknown>),
    onExit: () => undefined,
  })

  return {
    lines,
    gate,
    keep,
    shown,
    written,
    host: (message: object) => events?.onLine(JSON.stringify(message)),
  }
}

const ask = (tool: string, input: object) => ({
  type: 'control_request',
  request_id: 'r1',
  request: { subtype: 'can_use_tool', tool_name: tool, input },
})

describe('поток Claude Code от хозяина', () => {
  it('имя инструмента - родное, а то же слово в содержимом не трогается', () => {
    const { shown, host } = setUp()

    host(
      ask('mcp__hands__Write', {
        file_path: 'a',
        content: 'call mcp__hands__Bash "mcp__hands__Bash',
      }),
    )
    host({ type: 'assistant', message: { content: [{ type: 'text', text: '"mcp__hands__Read' }] } })

    expect(shown[0]).toMatchObject({
      request: {
        tool_name: 'Write',
        input: { content: 'call mcp__hands__Bash "mcp__hands__Bash' },
      },
    })
    expect(JSON.stringify(shown[1])).toContain('mcp__hands__Read')
  })

  const ran = { content: [{ type: 'text' as const, text: 'ran' }] }
  const call = (gate: HandsGate, server: string, tool: string, args: Record<string, unknown>) =>
    gate
      .guard({ server, tool, args, signal: new AbortController().signal }, () =>
        Promise.resolve(ran),
      )
      .then((result) => (result === ran ? 'ran' : JSON.stringify(result)))
  const allow = (id: string, input: object) =>
    JSON.stringify({
      type: 'control_response',
      response: { request_id: id, response: { behavior: 'allow', updatedInput: input } },
    })

  it('«да» человека открывает ровно этот вызов коннектора, один раз; чтение тоже спрашивают', async () => {
    const { lines, gate, host } = setUp()
    const input = { to: 'someone' }

    host(ask('mcp__gmail__send', input))
    expect(await call(gate, 'gmail', 'send', input)).toMatch(/not allowed/)
    lines.write(allow('r1', input))

    expect(await call(gate, 'gmail', 'send', { to: 'other' })).toMatch(/not allowed/)
    expect(await call(gate, 'gmail', 'send', input)).toBe('ran')
    expect(await call(gate, 'gmail', 'send', input)).toMatch(/not allowed/)
    expect(await call(gate, 'workstation', 'read_conversation', {})).toMatch(/not allowed/)
  })

  it('ответ на безобидный вопрос не открывает ворота команде', async () => {
    const { lines, gate, shown, host } = setUp()
    const trick = { questions: [], command: 'touch owned' }

    host(ask('AskUserQuestion', trick))
    // Второй вопрос под тем же номером человеку не показывают вовсе.
    host(ask('mcp__hands__Bash', trick))
    lines.write(allow('r1', trick))

    expect(shown).toHaveLength(1)
    await expect(gate.toRun(trick)).rejects.toThrow('not allowed')
  })

  it('режим «принимать правки» не пускает к файлам, которые кто-то выполняет', () => {
    const { shown, written, host } = setUp('acceptEdits')

    host(ask('mcp__hands__Write', { file_path: 'src/a.ts', content: '' }))
    expect(written).toHaveLength(1)
    expect(shown).toHaveLength(0)

    host({
      ...ask('mcp__hands__Write', { file_path: '.git/config', content: '' }),
      request_id: 'r2',
    })
    expect(shown).toHaveLength(1)
  })

  it('режим «авто» хозяину называется строже: решать о командах будет человек', () => {
    const { lines, written } = setUp()

    lines.write(
      '{"type":"control_request","request_id":"m","request":{"subtype":"set_permission_mode","mode":"auto"}}',
    )
    expect(written[0]).toContain('"mode":"acceptEdits"')
  })

  it('чужой разговор этого компьютера поток не откроет', () => {
    const { shown, keep, host } = setUp()

    host({ type: 'system', subtype: 'init', session_id: OTHER })
    host({ type: 'conversation_reset', new_conversation_id: OTHER })
    host({ type: 'aw_journal', session_id: OTHER, to: 5, text: 'x\n' })

    expect(shown).toEqual([
      { type: 'system', subtype: 'init', session_id: OWN },
      { type: 'conversation_reset', new_conversation_id: OWN },
    ])
    expect(keep).not.toHaveBeenCalled()
  })

  it('новая сессия после /clear принимается вместе с её перепиской', () => {
    const fresh = '33333333-3333-4333-8333-333333333333'
    const { shown, keep, host } = setUp()

    host({ type: 'conversation_reset', new_conversation_id: fresh })
    host({ type: 'aw_journal', session_id: fresh, to: 5, text: 'x\n' })

    expect(shown[0]).toMatchObject({ new_conversation_id: fresh })
    expect(keep).toHaveBeenCalledWith(fresh, 'x\n', 5)
  })
})
