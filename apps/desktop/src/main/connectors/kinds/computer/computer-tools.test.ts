import { it, expect, describe } from 'vitest'

import type { SourceLaunch } from '../../connector-source'
import type { ComputerAgent } from '../../../computer/computer-agent'
import type { ComputerAnswer } from '../../../computer/computer-agent.types'
import type { DeskCall } from '../../../computer/computer-desk.types'
import { ComputerError } from '../../../computer/computer-error'
import { COMPUTER_TOOLS, createComputerSource } from './computer-tools'

const ANSWER: ComputerAnswer = { picture: { data: 'AAA', mimeType: 'image/png' }, text: 'shot' }

const LAUNCH: SourceLaunch = {
  id: 'launch-1',
  projectPath: '/work/roas-radar',
  workDir: '/work/roas-radar',
  conversationId: 'conversation-1',
  provider: 'codex',
}

/** Агент, который записывает, что у него попросили, и отвечает снимком (или бросает). */
const fakeAgent = (fail?: Error) => {
  const calls: { method: string; call: DeskCall; args: unknown[] }[] = []
  const released: string[] = []
  const record =
    (method: string) =>
    (call: DeskCall, ...args: unknown[]) => {
      calls.push({ method, call, args })

      return fail ? Promise.reject(fail) : Promise.resolve(ANSWER)
    }
  const agent = {
    screenshot: record('screenshot'),
    zoom: (call: DeskCall, ...args: unknown[]) => {
      calls.push({ method: 'zoom', call, args })

      return Promise.resolve(ANSWER.picture)
    },
    click: record('click'),
    move: record('move'),
    drag: record('drag'),
    scroll: record('scroll'),
    type: record('type'),
    key: record('key'),
    openApp: record('openApp'),
    done: (key: string) => released.push(key),
    release: () => undefined,
    endConversation: () => undefined,
  } as unknown as ComputerAgent

  return { agent, calls, released }
}

const source = (fail?: Error) => {
  const fake = fakeAgent(fail)

  return { ...fake, source: createComputerSource(fake.agent, () => undefined) }
}

describe('computer tools', () => {
  it('reads with screenshot and zoom, everything that touches the mouse or keys writes, send is outbound', () => {
    const access = Object.fromEntries(COMPUTER_TOOLS.map((tool) => [tool.name, tool.access]))

    expect(access).toEqual({
      attach_file: 'outbound',
      screenshot: 'read',
      zoom: 'read',
      click: 'write',
      move: 'write',
      drag: 'write',
      scroll: 'write',
      type: 'write',
      key: 'write',
      steps: 'write',
      open_app: 'write',
      // Сообщение людям - только send, ступень отправки (ADR 0240).
      send: 'outbound',
    })
  })

  it('answers with the picture and its note, and keys the desk by conversation and project', async () => {
    const { source: computer, calls } = source()
    const result = await computer.callTool('click', { x: 10, y: 20, clicks: 2 }, undefined, LAUNCH)

    expect(result.content).toEqual([
      { type: 'image', data: 'AAA', mimeType: 'image/png' },
      { type: 'text', text: 'shot' },
    ])
    expect(calls[0]).toMatchObject({
      method: 'click',
      call: {
        key: 'conversation-1',
        label: 'roas-radar',
        // Капсула говорит, чья это работа (ADR 0253).
        owner: { provider: 'codex', projectPath: '/work/roas-radar' },
      },
      args: [
        { x: 10, y: 20 },
        { button: 'left', count: 2, chord: null },
      ],
    })
  })

  it('gives the capsule the model words for the step, or the action itself without them', async () => {
    const { source: computer, calls } = source()

    await computer.callTool(
      'click',
      { x: 1, y: 2, intent: '  Opening\n the menu ' },
      undefined,
      LAUNCH,
    )
    await computer.callTool('key', { keys: 'cmd+t' }, undefined, LAUNCH)
    await computer.callTool('type', { text: 'secret' }, undefined, LAUNCH)

    expect(calls.map((one) => one.call.step)).toEqual([
      { kind: 'intent', text: 'Opening the menu' },
      { kind: 'action', action: 'key', detail: 'cmd+t' },
      // Набранный текст бывает паролем - капсула на экране его не повторяет.
      { kind: 'action', action: 'type', detail: '' },
    ])
    expect(COMPUTER_TOOLS.every((tool) => 'intent' in (tool.inputSchema.properties ?? {}))).toBe(
      true,
    )
  })

  // ADR 0253: последний шаг отдаёт экран человеку сразу; отказ и сбой - не последний.
  it('gives the screen back after a call marked done, but not after a failed one', async () => {
    const { source: computer, released } = source()

    await computer.callTool('click', { x: 1, y: 2 }, undefined, LAUNCH)
    expect(released).toEqual([])

    await computer.callTool('click', { x: 1, y: 2, done: true }, undefined, LAUNCH)
    await computer.callTool('screenshot', { done: true }, undefined, LAUNCH)
    expect(released).toEqual(['conversation-1', 'conversation-1'])

    const failing = source(new ComputerError('busy', 'Another conversation is using it.'))

    await failing.source.callTool('click', { x: 1, y: 2, done: true }, undefined, LAUNCH)
    expect(failing.released).toEqual([])
    expect(COMPUTER_TOOLS.every((tool) => 'done' in (tool.inputSchema.properties ?? {}))).toBe(true)
  })

  it('passes expect to the click and marks a refused click as an error with its screenshot', async () => {
    const { calls } = source()
    const refusing = createComputerSource(
      {
        ...fakeAgent().agent,
        click: (call: DeskCall, ...args: unknown[]) => {
          calls.push({ method: 'click', call, args })

          return Promise.resolve({ ...ANSWER, text: 'Nothing was clicked.', isRefusal: true })
        },
      } as unknown as ComputerAgent,
      () => undefined,
    )
    const result = await refusing.callTool(
      'click',
      { x: 1, y: 2, expect: ' Save ' },
      undefined,
      LAUNCH,
    )
    const blank = await refusing.callTool('click', { x: 1, y: 2, expect: '  ' }, undefined, LAUNCH)

    expect(calls[0]?.args[1]).toEqual({ button: 'left', count: 1, chord: null, expect: 'Save' })
    expect(result).toMatchObject({
      isError: true,
      content: [{ type: 'image' }, { type: 'text', text: 'Nothing was clicked.' }],
    })
    expect(blank).toMatchObject({ isError: true })
    expect(calls).toHaveLength(1)
  })

  it('turns scroll direction and notches into pixels', async () => {
    const { source: computer, calls } = source()

    await computer.callTool('scroll', { x: 1, y: 2, direction: 'up', amount: 3 }, undefined, LAUNCH)

    expect(calls[0]?.args[1]).toEqual({ down: -240, right: 0 })
  })

  it('tells the model what is wrong with its arguments instead of failing the call', async () => {
    const { source: computer, calls } = source()

    const noPoint = await computer.callTool('click', { x: 10 }, undefined, LAUNCH)
    const badKey = await computer.callTool('key', { keys: 'cmd+banana' }, undefined, LAUNCH)
    const badButton = await computer.callTool(
      'click',
      { x: 1, y: 1, button: 'side' },
      undefined,
      LAUNCH,
    )

    expect(noPoint).toMatchObject({ isError: true })
    expect(badKey.content).toEqual([
      { type: 'text', text: 'Unknown key "banana" in "cmd+banana".' },
    ])
    expect(badButton).toMatchObject({ isError: true })
    expect(calls).toHaveLength(0)
  })

  it('types whitespace as it is: a lone new line is text too', async () => {
    const { source: computer, calls } = source()

    await computer.callTool('type', { text: '\n' }, undefined, LAUNCH)
    const empty = await computer.callTool('type', { text: '' }, undefined, LAUNCH)

    expect(calls[0]?.args).toEqual(['\n', false])
    expect(empty).toMatchObject({ isError: true })
  })

  // Сообщение в несколько строк не уходит одним слепым вызовом (ADR 0095).
  it('refuses text with line breaks together with submit before touching the keyboard', async () => {
    const { source: computer, calls } = source()

    const refused = await computer.callTool(
      'type',
      { text: 'Hi Ana,\r\n\r\nTwo questions', submit: true },
      undefined,
      LAUNCH,
    )

    expect(refused.isError).toBe(true)
    expect(refused.content).toEqual([
      {
        type: 'text',
        text: expect.stringMatching(/without submit.*send it with send/) as unknown,
      },
    ])
    expect(calls).toHaveLength(0)

    await computer.callTool('type', { text: 'ls -la', submit: true }, undefined, LAUNCH)

    expect(calls[0]?.args).toEqual(['ls -la', true])
  })

  it('tells the model that a line break is Shift+Return and to check before Return', () => {
    const type = COMPUTER_TOOLS.find((tool) => tool.name === 'type')

    expect(type?.description).toMatch(/Shift\+Return.*never a bare Return/)
    expect(type?.description).toMatch(/Check the field in the screenshot/)
    expect(type?.description).toMatch(/a message to people goes only with send/)
    expect(type?.inputSchema.properties).toHaveProperty('submit')
  })

  it('passes the user pressing Stop on to the model as text', async () => {
    const stop = new ComputerError('stopped', 'The user pressed Stop.')
    const { source: computer } = source(stop)
    const result = await computer.callTool('screenshot', {}, undefined, LAUNCH)

    expect(result).toEqual({
      content: [{ type: 'text', text: 'The user pressed Stop.' }],
      isError: true,
    })
  })
})
