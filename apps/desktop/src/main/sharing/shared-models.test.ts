import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import { it, expect, describe, afterEach } from 'vitest'

import type { ConnectionModel } from '@shared/open-models'

import { readConfig } from '@agentic-workstation/relay/config'
import { createRelay } from '@agentic-workstation/relay/server'

import { startPair } from './__fixtures__/live-pair'
import { SharedModels } from './guest/shared-models'
import { ModelMeter } from './host/model-meter'
import { startModelsAgent } from './host/models-agent'

const MODEL: ConnectionModel = {
  id: 'qwen',
  name: 'Qwen',
  tools: true,
  reasoning: false,
  context: 64_000,
}

const cleanups: (() => Promise<unknown> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

/** Сервер моделей хозяина: отвечает потоком и помнит, с чем к нему пришли. */
const modelServer = async () => {
  const calls: { url: string; key: string; body: Record<string, unknown> }[] = []
  const state = { dropped: false }
  const server = createServer((request, response) => {
    const parts: Buffer[] = []

    request.on('data', (bytes: Buffer) => void parts.push(bytes))
    request.on('end', () => {
      const body = JSON.parse(Buffer.concat(parts).toString()) as Record<string, unknown>

      calls.push({ url: request.url ?? '', key: request.headers.authorization ?? '', body })
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.write('data: {"choices":[{"delta":{"content":"hi"}}]}\n\n')
      response.on('close', () => void (state.dropped = !response.writableEnded))

      if (JSON.stringify(body['messages']).includes('endless')) return

      response.end(
        'data: {"choices":[{"finish_reason":"stop"}],"usage":{"prompt_tokens":100,"completion_tokens":7,"prompt_tokens_details":{"cached_tokens":60}}}\n\ndata: [DONE]\n\n',
      )
    })
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  cleanups.push(() => {
    server.closeAllConnections()
    server.close()
  })

  return { calls, state, baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` }
}

const shared = async (refusal: { text: string | null } = { text: null }) => {
  const relay = createRelay(
    { ...readConfig({}), staticDir: '', logLevel: 'silent' },
    () => undefined,
  )
  const url = `ws://127.0.0.1:${await relay.listen(0)}`

  cleanups.push(() => relay.close())

  const server = await modelServer()
  const pair = await startPair(url, 'opencode', (start) =>
    startModelsAgent(
      { connection: () => ({ baseUrl: server.baseUrl, key: 'sk-host-secret', models: [MODEL] }) },
      { ...start, refusal: () => refusal.text },
    ),
  )

  cleanups.push(() => pair.stop())

  const models = new SharedModels(() => undefined)

  models.attach({
    joined: () => pair.guest.joined(),
    openAgent: (id, request, ports) => pair.guest.openAgent(id, request, ports),
  })
  models.changed()
  await expect.poll(() => models.list[0]?.state).toBe('ok')

  const id = models.list[0]?.id ?? ''
  const ask = (body: object, path = 'chat/completions', signal = new AbortController().signal) =>
    models.send(id, { path, body: Buffer.from(JSON.stringify(body)), signal })

  return { pair, server, models, id, ask }
}

describe('модели по чужому ключу', () => {
  it('меню - из моделей хозяина, ответ - потоком, ключ и расход - у него', async () => {
    const { pair, server, models, ask } = await shared()

    expect(models.list[0]).toMatchObject({ label: 'host', baseUrl: '', models: [MODEL] })

    const response = await ask({ model: 'qwen', stream: true, messages: [] })

    expect(response.headers.get('content-type')).toBe('text/event-stream')
    expect(await response.text()).toContain('"content":"hi"')
    expect(server.calls).toEqual([
      {
        url: '/v1/chat/completions',
        key: 'Bearer sk-host-secret',
        body: {
          model: 'qwen',
          stream: true,
          messages: [],
          stream_options: { include_usage: true },
        },
      },
    ])
    expect(pair.host.view().shared[0]?.today).toEqual({ turns: 1, tokens: 47 })
    expect(JSON.stringify(models.list)).not.toContain('127.0.0.1')
  })

  it('чужая модель и другой адрес сервера хозяина закрыты', async () => {
    const { server, ask } = await shared()
    const refused = await ask({ model: 'expensive', messages: [] })

    expect(refused.status).toBe(400)
    await expect(ask({ model: 'qwen' }, '../admin')).rejects.toThrow()
    expect(server.calls).toEqual([])
  })

  it('платные дополнения, запасные модели и картинки из сети хозяина до сервера не доходят', async () => {
    const { server, ask } = await shared()
    const picture = (url: string) => ({
      model: 'qwen',
      messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url } }] }],
    })

    await (await ask({ model: 'qwen', messages: [], models: ['expensive'], plugins: [{}] })).text()
    expect(server.calls[0]?.body).toEqual({ model: 'qwen', messages: [] })
    expect((await ask(picture('http://192.168.1.1/admin'))).status).toBe(400)
    expect((await ask(picture('data:image/png;base64,AA'))).status).toBe(200)
  })

  it('потолок дня - отказ до сервера', async () => {
    const { server, ask } = await shared({ text: 'The daily limit is used up.' })
    const refused = await ask({ model: 'qwen', messages: [] })

    expect(refused.status).toBe(429)
    expect(await refused.text()).toContain('daily limit')
    expect(server.calls).toEqual([])
  })

  it('остановленный ход снимает запрос у хозяина', async () => {
    const { server, ask } = await shared()
    const stop = new AbortController()
    const response = await ask(
      { model: 'qwen', messages: [{ role: 'user', content: 'endless' }] },
      'chat/completions',
      stop.signal,
    )

    expect(response.status).toBe(200)
    stop.abort()
    await expect.poll(() => server.state.dropped).toBe(true)
  })

  it('пауза видна в подключениях, а исчерпанный ключ отвечает отказом, а не сбоем связи', async () => {
    const { pair, models, ask } = await shared()

    await pair.host.setLimit(pair.id, 1)
    await (await ask({ model: 'qwen', stream: true, messages: [] })).text()
    await expect.poll(() => pair.guest.joined()[0]?.state, { timeout: 3000 }).toBe('spent')

    const refused = await ask({ model: 'qwen', messages: [] })

    expect(refused.status).toBe(429)
    expect(await refused.text()).toContain('daily limit')

    await pair.host.setPaused(pair.id, true)
    await expect.poll(() => models.list[0]?.state, { timeout: 3000 }).toBe('offline')
  })
})

describe('счётчик расхода модели', () => {
  const metered = (body: number, pieces: string[], ok = true) => {
    const total = { turns: 0, tokens: 0 }
    const meter = new ModelMeter(body, ({ turns, tokens }) => {
      total.turns += turns
      total.tokens += tokens
    })

    for (const piece of pieces) meter.take(Buffer.from(piece))

    const during = { ...total }

    meter.settle(ok)
    meter.settle(ok)

    return { during, total }
  }

  it('ввод в счёте сразу, а конец ставит точный расход, как бы ни был записан JSON', () => {
    const { during, total } = metered(400, [
      'data: {"choices":[{"delta":{"content":"hi"}}]}\n',
      'data: {"choices":[{"finish_reason" : "stop"}], "usage" : {"prompt_tokens" : 200,',
      ' "completion_tokens" : 100}}\n\ndata: [DONE]\n',
    ])

    expect(during.tokens).toBe(100)
    expect(total).toEqual({ turns: 1, tokens: 300 })
  })

  it('оборванный ответ и ответ без расхода считаются примерно, отказ - нет', () => {
    const said = `data: {"choices":[{"delta":{"content":"${'x'.repeat(400)}"}}]}\n`

    expect(metered(400, [said]).total.tokens).toBeGreaterThan(190)
    expect(metered(400, [], false).total).toEqual({ turns: 0, tokens: 0 })
  })

  it('ответ одним JSON; вызов инструмента - расход, но не ход', () => {
    const body = {
      choices: [{ finish_reason: 'tool_calls', message: {} }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    }

    expect(metered(4, [JSON.stringify(body)]).total).toEqual({ turns: 0, tokens: 15 })
  })
})
