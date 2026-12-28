import { it, expect, describe, afterEach } from 'vitest'

import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

import { FakeHub } from '../../../browser/__fixtures__/fake-hub'
import { createBrowserSource } from './browser-tools'

const text = (result: CallToolResult): string =>
  result.content.map((item) => (item.type === 'text' ? item.text : `[${item.type}]`)).join('\n')

describe('steps: несколько действий в браузере одним вызовом (ADR 0216)', () => {
  const sources: ReturnType<typeof createBrowserSource>[] = []

  afterEach(async () => {
    await Promise.all(sources.splice(0).map((source) => source.dispose()))
  })

  const setup = () => {
    const hub = new FakeHub()

    hub.connect('work', 'Work')

    const source = createBrowserSource(hub)
    const launch = { id: 'p1', projectPath: '/p', workDir: '/p', conversationId: 'tab-1' }

    sources.push(source)

    return {
      hub,
      call: (name: string, args: Record<string, unknown> = {}) =>
        source.callTool(name, args, undefined, launch),
    }
  }

  const keysSent = (hub: FakeHub) =>
    hub.requests
      .filter((request) => request.method === 'cdp')
      .map((request) => request.params['params'] as Record<string, unknown>)
      .filter((params) => params['type'] === 'keyDown' || params['type'] === 'rawKeyDown')
      .map((params) => params['key'])

  it('делает шаги по очереди и отвечает одним ответом: что сделал каждый и где вкладка', async () => {
    const { hub, call } = setup()

    await call('open', { url: 'https://example.com/' })

    const result = await call('steps', {
      steps: [
        { do: 'press', keys: 'Tab' },
        { do: 'press', keys: 'Escape' },
      ],
    })

    expect(result.isError).toBeFalsy()
    expect(keysSent(hub)).toEqual(['Tab', 'Escape'])
    expect(text(result)).toMatch(/^1\. press: done\.\n2\. press: done\./)
    expect(text(result)).toMatch(/URL: /)
  })

  it('останавливается на первом отказе и говорит, какие шаги не сделаны', async () => {
    const { hub, call } = setup()

    await call('open', { url: 'https://example.com/' })

    const result = await call('steps', {
      steps: [
        { do: 'press', keys: 'Tab' },
        { do: 'click', ref: 'e99' },
        { do: 'press', keys: 'Enter' },
      ],
    })

    expect(result.isError).toBe(true)
    expect(keysSent(hub)).toEqual(['Tab'])
    expect(text(result)).toMatch(/2\. click: Element e99 is not on the page of this tab/)
    expect(text(result)).toMatch(/Step 3 was not done\./)
  })

  it('не знает загрузки файла и чужих видов шага', async () => {
    const { call } = setup()
    const upload = await call('steps', { steps: [{ do: 'upload', ref: 'e1', files: ['/p/a'] }] })

    expect(upload.isError).toBe(true)
    expect(text(upload)).toMatch(/"do"/)

    const empty = await call('steps', { steps: [] })

    expect(text(empty)).toMatch(/1 to 8 steps/)
  })
})
