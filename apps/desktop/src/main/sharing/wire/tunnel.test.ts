import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import { it, expect, describe, afterEach } from 'vitest'

import { Channels } from './channels'
import { joinLocal, TunnelMouth } from './tunnel'

const open: { close: () => void }[] = []

afterEach(() => {
  for (const one of open.splice(0)) one.close()
})

/** Служба гостя и порт у хозяина, за которым она стоит. */
const tunnel = async () => {
  const service = createServer((request, response) => {
    let size = 0

    request.on('data', (bytes: Buffer) => void (size += bytes.length))
    request.on('end', () => response.end(`${request.url ?? ''} ${size}`))
  })

  await new Promise<void>((resolve) => service.listen(0, '127.0.0.1', resolve))
  open.push(service)

  const { port } = service.address() as AddressInfo
  const guest: Channels = new Channels({
    side: 'guest',
    send: (body) => host.receive(body),
    onOpen: (channel) => joinLocal(channel, port),
  })
  const host: Channels = new Channels({
    side: 'host',
    send: (body) => guest.receive(body),
    onOpen: () => undefined,
  })
  const mouth = await TunnelMouth.open(() => host.open({ kind: 'tunnel' }))

  open.push(mouth)

  return { mouth, host, service }
}

describe('туннель', () => {
  it('запрос процесса хозяина доходит до службы гостя, большой - целиком', async () => {
    const { mouth } = await tunnel()
    const at = `http://127.0.0.1:${mouth.port}`

    expect(await (await fetch(`${at}/mcp/hands`)).text()).toBe('/mcp/hands 0')

    const big = await fetch(`${at}/big`, { method: 'POST', body: Buffer.alloc(700_000, 1) })

    expect(await big.text()).toBe('/big 700000')
  })

  it('связь кончилась - соединения рвутся, а новое не висит', async () => {
    const { mouth, host } = await tunnel()

    host.dispose({ reason: 'revoked', code: null })

    await expect(fetch(`http://127.0.0.1:${mouth.port}/`)).rejects.toThrow()
  })

  it('службы на той стороне нет - соединение рвётся, а не висит', async () => {
    const { mouth, service } = await tunnel()

    service.closeAllConnections()
    await new Promise((resolve) => service.close(resolve))

    await expect(fetch(`http://127.0.0.1:${mouth.port}/`)).rejects.toThrow()
  })
})
