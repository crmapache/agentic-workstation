import { it, expect, describe } from 'vitest'

import type { MarkPoint } from '@shared/walkthrough'

import type { NativeCall } from '../native-tools'
import type { ComputerAgent } from '../../../computer/computer-agent'
import type { ComputerAnswer } from '../../../computer/computer-agent.types'
import { ComputerError } from '../../../computer/computer-error'
import type { Glance } from '../../../computer/computer-seen'
import type { SceneWindow } from '../../../computer/screen-scene'
import type { WalkthroughDesk } from '../../../walkthrough/walkthrough-desk'
import { showOutput } from './walkthrough-show'

const BOARD: SceneWindow = {
  id: 1,
  isOrdinary: true,
  bounds: { x: 0, y: 0, width: 900, height: 700 },
}
const MENU: SceneWindow = {
  id: 2,
  isOrdinary: true,
  bounds: { x: 100, y: 0, width: 200, height: 300 },
}

const CALL: NativeCall = {
  launch: { id: 'l1', conversationId: 'c1', projectPath: '/p' } as NativeCall['launch'],
  signal: undefined,
}

/** Стол показа и Computer Use понарошку: что делали, по порядку, и что отвечали. */
const harness = (options: { pictures?: string[]; refuse?: string; menuAfter?: number } = {}) => {
  const did: string[] = []
  const pictures = [...(options.pictures ?? ['a', 'b', 'c', 'd', 'e'])]
  let actions = 0
  const glance = (): Glance => ({
    inputAt: 0,
    scene:
      options.menuAfter !== undefined && actions >= options.menuAfter ? [MENU, BOARD] : [BOARD],
  })
  const answer = (said: string, isRefusal = false): ComputerAnswer => ({
    picture: { data: pictures.shift() ?? 'z', mimeType: 'image/png' },
    text: `${said} Screenshot of display 1 of 1, 900x700 px: coordinates of your actions are pixels of this picture.`,
    ...(isRefusal ? { isRefusal } : {}),
  })
  const act = (said: string, expect?: string) => {
    actions += 1
    did.push(said)

    return Promise.resolve(
      expect && options.refuse === expect
        ? answer(`Under the pointer is something else, not "${expect}".`, true)
        : answer(said),
    )
  }
  const computer = {
    glance,
    aim: (_key: string, pixels: readonly MarkPoint[]) => ({
      display: { id: 1 },
      toScreen: (pixel: MarkPoint) => pixel,
      pixels,
    }),
    click: (_call: unknown, at: MarkPoint, opts: { expect?: string }) =>
      act(`Clicked ${opts.expect ?? `(${at.x}, ${at.y})`}.`, opts.expect),
    key: (_call: unknown, _chord: unknown, label: string) => act(`Pressed ${label}.`),
    screenshot: () => Promise.resolve(answer('')),
  } as unknown as ComputerAgent
  const desk = {
    highlight: (_key: string, _corners: unknown, say: string) => {
      did.push(`highlight: ${say}`)

      return Promise.resolve({ note: 'Lit.' })
    },
  } as unknown as WalkthroughDesk

  return { api: { desk, computer, dial: { start: null } }, did }
}

const textOf = (output: Awaited<ReturnType<typeof showOutput>>) =>
  output.result.content.map((part) => (part.type === 'text' ? part.text : '')).join('')

const KNIGHT = [
  { do: 'highlight', x0: 600, y0: 560, x1: 680, y1: 630, say: 'Это конь.' },
  { do: 'click', x: 650, y: 595, expect: 'white knight, g1' },
  { do: 'highlight', x0: 550, y0: 460, x1: 610, y1: 510, say: 'Он прыгнет сюда.' },
  { do: 'click', x: 580, y: 488, expect: 'f3' },
]

describe('show: a piece of the walkthrough in one call (ADR 0138)', () => {
  it('runs highlights and clicks in order and answers with one screenshot at the end', async () => {
    const { api, did } = harness()
    const output = await showOutput({ steps: KNIGHT }, api, CALL)
    const images = output.result.content.filter((part) => part.type === 'image')

    expect(did).toEqual([
      'highlight: Это конь.',
      'Clicked white knight, g1.',
      'highlight: Он прыгнет сюда.',
      'Clicked f3.',
    ])
    expect(images).toHaveLength(1)
    expect(output.result.isError).toBeUndefined()
    expect(textOf(output)).toContain('4. click: Clicked f3.')
  })

  it('stops at a refused click and says which steps were not done', async () => {
    const { api, did } = harness({ refuse: 'white knight, g1' })
    const output = await showOutput({ steps: KNIGHT }, api, CALL)

    expect(did).toEqual(['highlight: Это конь.', 'Clicked white knight, g1.'])
    expect(output.result.isError).toBe(true)
    expect(textOf(output)).toContain('Steps 3-4 were not done.')
  })

  it('stops when a step changed nothing on the screen', async () => {
    const { api, did } = harness({ pictures: ['a', 'a'] })
    const output = await showOutput(
      {
        steps: [
          { do: 'click', x: 10, y: 10 },
          { do: 'key', keys: 'escape' },
          { do: 'click', x: 20, y: 20 },
        ],
      },
      api,
      CALL,
    )

    expect(did).toEqual(['Clicked (10, 10).', 'Pressed escape.'])
    expect(textOf(output)).toContain('It changed nothing on the screen.')
    expect(output.result.isError).toBe(true)
  })

  it('stops before a point where a window opened that the model has not seen', async () => {
    const { api, did } = harness({ menuAfter: 1 })
    const output = await showOutput(
      {
        steps: [
          { do: 'click', x: 150, y: 10, expect: 'View' },
          { do: 'click', x: 190, y: 36, expect: 'Edge Notation' },
        ],
      },
      api,
      CALL,
    )

    expect(did).toEqual(['Clicked View.'])
    expect(textOf(output)).toMatch(/windows where you aimed changed/)
  })

  it('checks every step before the first one runs', async () => {
    const { api, did } = harness()

    await expect(
      showOutput(
        {
          steps: [
            { do: 'click', x: 10, y: 10 },
            { do: 'highlight', x0: 1, y0: 1, x1: 5, y1: 5 },
          ],
        },
        api,
        CALL,
      ),
    ).rejects.toThrow(/Step 2/)
    expect(did).toEqual([])
  })

  it('stops with the words of a hand failure and keeps what was done', async () => {
    const { api, did } = harness()

    api.computer.key = () => Promise.reject(new ComputerError('failed', 'The app did not answer.'))
    const output = await showOutput(
      {
        steps: [
          { do: 'click', x: 10, y: 10 },
          { do: 'key', keys: 'escape' },
          { do: 'click', x: 20, y: 20 },
        ],
      },
      api,
      CALL,
    )

    expect(did).toEqual(['Clicked (10, 10).'])
    expect(textOf(output)).toContain('2. key: The app did not answer.')
    expect(textOf(output)).toContain('Step 3 was not done.')
  })

  it('refuses an empty or too long piece and an unknown step', async () => {
    const { api } = harness()

    await expect(showOutput({ steps: [] }, api, CALL)).rejects.toThrow(/1 to 8 steps/)
    await expect(
      showOutput({ steps: Array.from({ length: 9 }, () => ({ do: 'wait' })) }, api, CALL),
    ).rejects.toThrow(/1 to 8 steps/)
    await expect(showOutput({ steps: [{ do: 'fly' }] }, api, CALL)).rejects.toThrow(/"do"/)
  })
})
