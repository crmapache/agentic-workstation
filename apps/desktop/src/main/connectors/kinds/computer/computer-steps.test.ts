import { it, expect, describe } from 'vitest'

import type { SourceLaunch } from '../../connector-source'
import type { ComputerAgent } from '../../../computer/computer-agent'
import type { ComputerAnswer } from '../../../computer/computer-agent.types'
import type { DeskCall } from '../../../computer/computer-desk.types'
import { createComputerSource } from './computer-tools'

const LAUNCH: SourceLaunch = {
  id: 'launch-1',
  projectPath: '/work/site',
  workDir: '/work/site',
  conversationId: 'conversation-1',
}

/** Агент понарошку: что делали по порядку, у каждого ответа свой снимок. */
const harness = () => {
  const did: { method: string; call: DeskCall; args: unknown[] }[] = []
  let shots = 0
  const answer = (): ComputerAnswer => {
    shots += 1

    return {
      picture: { data: `shot-${shots}`, mimeType: 'image/png' },
      text: `Done. Screenshot of display 1 of 1, 900x700 px: coordinates of your actions are pixels of this picture.`,
    }
  }
  const record =
    (method: string) =>
    (call: DeskCall, ...args: unknown[]) => {
      did.push({ method, call, args })

      return Promise.resolve(answer())
    }
  const agent = {
    glance: () => ({ inputAt: 0, scene: [] }),
    aim: () => ({ display: { id: 1 }, toScreen: (pixel: unknown) => pixel }),
    screenshot: record('screenshot'),
    click: record('click'),
    type: record('type'),
    key: record('key'),
    release: () => undefined,
    endConversation: () => undefined,
  } as unknown as ComputerAgent
  const source = createComputerSource(agent, () => undefined)

  return {
    did,
    call: (args: Record<string, unknown>) => source.callTool('steps', args, undefined, LAUNCH),
  }
}

const textOf = (result: Awaited<ReturnType<ReturnType<typeof harness>['call']>>) =>
  result.content.map((part) => (part.type === 'text' ? part.text : `[${part.type}]`)).join('\n')

describe('steps: несколько действий Computer Use одним вызовом (ADR 0216)', () => {
  it('кликнуть в поле, набрать, нажать Return - один вызов и один снимок', async () => {
    const { did, call } = harness()
    const result = await call({
      intent: 'Searching for the invoice',
      steps: [
        { do: 'click', x: 120, y: 40, expect: 'Search' },
        { do: 'type', text: 'invoice 42' },
        { do: 'key', keys: 'return' },
      ],
    })

    expect(did.map((one) => one.method)).toEqual(['click', 'type', 'key'])
    expect(result.content.filter((part) => part.type === 'image')).toHaveLength(1)
    expect(result.isError).toBeFalsy()
    expect(textOf(result)).toMatch(/1\. click: Done\.\n2\. type: Done\.\n3\. key: Done\./)
    // Слова о всей цепочке капсула показывает у каждого шага без своих слов.
    expect(did.map((one) => one.call.step)).toEqual([
      { kind: 'intent', text: 'Searching for the invoice' },
      { kind: 'intent', text: 'Searching for the invoice' },
      { kind: 'intent', text: 'Searching for the invoice' },
    ])
  })

  it('Return сразу за многострочным текстом не уходит: сообщение сначала сверяют по снимку', async () => {
    const { did, call } = harness()
    const result = await call({
      steps: [
        { do: 'type', text: 'Hi Corey,\n\nthe report is ready.' },
        { do: 'key', keys: 'return' },
      ],
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toMatch(/Step 1: Return right after multi-line text/)
    expect(did).toEqual([])
  })

  it('ожидание в цепочке - по экрану: снимок с ожиданием, а не слепая пауза', async () => {
    const { did, call } = harness()

    await call({ steps: [{ do: 'wait', seconds: 3 }] })

    expect(did.map((one) => [one.method, one.args[1]])).toEqual([['screenshot', 3000]])
  })
})
