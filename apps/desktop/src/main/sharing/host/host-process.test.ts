import { rm, mkdtemp, realpath, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createServer as createSocket } from 'node:net'
import type { AddressInfo } from 'node:net'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { Channel, ChannelClose } from '../wire/channels'
import { Channels } from '../wire/channels'
import type { LineFence } from './fence'
import { HostProcess } from './host-process'

/** Подделка агента: выполняет просьбы, которые настоящему прислать нельзя, и говорит, что вышло. */
const AGENT = `
const { readFileSync, writeFileSync } = require('node:fs')
const { spawnSync } = require('node:child_process')
const http = require('node:http')
const out = (value) => process.stdout.write(JSON.stringify(value) + '\\n')
let confirm
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, path, port } = JSON.parse(line)
  const done = (result) => out({ id, result })
  try {
    if (method === 'prepare') {
      confirm = () => done('ready')
      return out({ method: 'preparing' })
    }
    if (method === 'confirm') return confirm()
    if (method === 'read') return done(readFileSync(path, 'utf8').length > 0 ? 'read' : 'empty')
    if (method === 'write') return done((writeFileSync(path, 'x'), 'written'))
    if (method === 'exec') return done(spawnSync('/bin/echo', ['hi']).error?.code ?? 'ran')
    if (method === 'home') return done(process.env.HOME)
    if (method === 'socket') return require('node:net').connect(path, () => done('reached')).on('error', (e) => done(e.code))
    if (method === 'crash') { process.stderr.write('died in ' + path); process.exit(3) }
    if (method === 'call') return http.get({ port, host: '127.0.0.1' }, () => done('reached')).on('error', (e) => done(e.code))
    done('unknown')
  } catch (error) { done(error.code) }
}).on('close', () => process.exit(0))
`

const fence: LineFence = {
  startsTurn: ({ method }) => method === 'turn',
  refuse: ({ id }, text) => ({ id, error: text }),
  fromGuest: (message) => {
    if (message['method'] === 'forbidden') return { reply: { id: message['id'], error: 'no' } }

    return message['method'] === 'silent' ? { drop: true } : { pass: message }
  },
  fromAgent: (message) => (message['result'] === 'read' ? { ...message, seen: true } : message),
}

let dir = ''
let agents: HostProcess[] = []

beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'aw-host-process-')))
  await writeFile(join(dir, 'agent.cjs'), AGENT)
})

afterEach(async () => {
  await Promise.all(agents.map((agent) => agent.stop()))
  agents = []
  await rm(dir, { recursive: true, force: true })
})

const start = async (localPorts: number[] = [], lineFence: LineFence = fence) => {
  const node = await realpath(process.execPath)
  const lines: Record<string, unknown>[] = []
  const closed: ChannelClose[] = []
  const guest: Channels = new Channels({
    side: 'guest',
    send: (body) => host.receive(body),
    onOpen: () => undefined,
  })
  const host: Channels = new Channels({
    side: 'host',
    send: (body) => guest.receive(body),
    onOpen: (channel) => {
      agents.push(
        new HostProcess(channel, {
          command: { file: node, args: [join(dir, 'agent.cjs')] },
          cwd: dir,
          env: { HOME: dir, PATH: '/usr/bin:/bin' },
          sandbox: {
            home: homedir(),
            readable: [node],
            writable: [dir],
            programs: [node],
            localPorts,
          },
          fence: lineFence,
        }),
      )
    },
  })
  const channel = guest.open({ kind: 'process' }) as Channel
  let text = ''

  channel.listen({
    onData: (bytes) => {
      text += bytes.toString()
      for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n')) {
        lines.push(JSON.parse(text.slice(0, at)) as Record<string, unknown>)
        text = text.slice(at + 1)
      }
    },
    onClose: (close) => void closed.push(close),
  })

  let id = 0
  const ask = async (message: Record<string, unknown>) => {
    const mine = (id += 1)

    channel.write(Buffer.from(`${JSON.stringify({ id: mine, ...message })}\n`))
    await expect.poll(() => lines.some((line) => line['id'] === mine), { timeout: 4000 }).toBe(true)

    return lines.find((line) => line['id'] === mine)
  }

  return { ask, channel, closed, lines }
}

describe('HostProcess', () => {
  it('onResponse возвращает исходный ответ гостю только после подтверждения служебной просьбы', async () => {
    let held: Record<string, unknown> | null = null
    const { channel, lines, closed } = await start([], {
      ...fence,
      onResponse: (response, send) => {
        if (response['id'] === 'setup' && response['result'] === 'ready') return held
        if (response['id'] !== 1) return response

        held = response
        send({ id: 'setup', method: 'prepare' })

        return null
      },
    })
    const read = { id: 1, method: 'read', path: join(dir, 'agent.cjs') }

    channel.write(Buffer.from(`${JSON.stringify(read)}\n`))
    // Уведомление доказывает, что агент получил просьбу. Ответит он только по сигналу теста.
    await expect.poll(() => lines.length, { timeout: 4000 }).toBeGreaterThan(0)
    expect(lines).toEqual([{ method: 'preparing' }])

    channel.write(Buffer.from('{"method":"confirm"}\n'))
    channel.end()
    // Дожидаемся всех строк, чтобы поймать и повтор ответа, и утечку служебного подтверждения.
    await expect.poll(() => closed, { timeout: 4000 }).toHaveLength(1)
    expect(lines).toEqual([{ method: 'preparing' }, { id: 1, result: 'read', seen: true }])
  })

  it('пускает строки через забор в обе стороны', async () => {
    const { ask, channel, lines } = await start()

    expect(await ask({ method: 'read', path: join(dir, 'agent.cjs') })).toMatchObject({
      result: 'read',
      seen: true,
    })
    expect(await ask({ method: 'forbidden' })).toEqual({ id: 2, error: 'no' })

    channel.write(Buffer.from('not json\n{"id":99,"method":"silent"}\n'))
    expect(await ask({ method: 'home' })).toMatchObject({ result: dir })
    expect(lines.some((line) => line['id'] === 99)).toBe(false)
  })

  it('упавший агент закрывает канал кодом и причиной без домашней папки хозяина', async () => {
    const { channel, closed } = await start()

    channel.write(Buffer.from(`{"id":1,"method":"crash","path":"${homedir()}/x"}\n`))
    await expect.poll(() => closed, { timeout: 4000 }).toEqual([{ reason: 'died in ~/x', code: 3 }])
  })

  it('закрытый канал гасит процесс', async () => {
    const { ask, channel } = await start()

    await ask({ method: 'home' })
    channel.close()

    await expect(agents[0]?.closed).resolves.toBeUndefined()
  })

  it.runIf(process.platform === 'darwin')(
    'песочница: дом хозяина, чужие программы и местные службы закрыты',
    async () => {
      const service = createServer((_request, response) => response.end('ok'))

      await new Promise<void>((resolve) => service.listen(0, '127.0.0.1', resolve))

      const { port } = service.address() as AddressInfo
      const closed = await start()

      expect(await closed.ask({ method: 'read', path: join(homedir(), '.zshrc') })).toMatchObject({
        result: 'EPERM',
      })
      expect(
        await closed.ask({ method: 'write', path: join(homedir(), 'aw-share-escape') }),
      ).toMatchObject({ result: 'EPERM' })
      expect(await closed.ask({ method: 'exec' })).toMatchObject({ result: 'EPERM' })
      expect(await closed.ask({ method: 'call', port })).toMatchObject({ result: 'EPERM' })
      expect(await closed.ask({ method: 'write', path: join(dir, 'ok') })).toMatchObject({
        result: 'written',
      })

      const opened = await start([port])

      expect(await opened.ask({ method: 'call', port })).toMatchObject({ result: 'reached' })
      service.closeAllConnections()
      service.close()
    },
  )

  it.skipIf(process.platform !== 'darwin')(
    'сокеты других программ и запись мимо своих папок закрыты',
    async () => {
      const socket = join(dir, 'other.sock')
      const other = createSocket(() => undefined)

      await new Promise<void>((resolve) => other.listen(socket, resolve))

      const { ask } = await start()

      expect(await ask({ method: 'socket', path: socket })).toMatchObject({ result: 'EPERM' })
      expect(await ask({ method: 'write', path: '/opt/aw-probe' })).toMatchObject({
        result: 'EPERM',
      })
      expect(await ask({ method: 'write', path: join(dir, 'mine') })).toMatchObject({
        result: 'written',
      })
      other.close()
    },
  )
})
