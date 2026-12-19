import { rm, stat, mkdtemp, readdir, readFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { EVERYWHERE } from '@shared/connector-availability'

import { JsonFile } from '../storage/json-file'
import type { LiveConnector } from './connector-live'
import { ConnectorRegistry } from './connector-registry'
import { blankConnector } from './connector-store'
import type { StoredConnectors } from './connector-store'
import { GatewayHost } from './gateway-host'
import type { GatewayServer } from './gateway/gateway'
import type { Launch } from './gateway/launches'
import { claudeMcpConfig } from './gateway/mcp-config'

const connector = (id: string, availability = EVERYWHERE) => ({
  ...blankConnector({ id, kind: 'mcp', label: id, serverName: id }),
  url: 'https://x.dev/mcp',
  auth: 'none' as const,
  transport: 'http' as const,
  availability,
})

const server: GatewayServer = {
  instructions: () => '',
  tools: () => Promise.resolve([]),
  call: () => Promise.resolve({ content: [] }),
}

type ServerEntry = { url: string; headers: Record<string, string> }

const status = (entry: ServerEntry): Promise<number> =>
  new Promise((resolve, reject) => {
    const outgoing = request(
      entry.url,
      { method: 'POST', headers: { ...entry.headers, 'Content-Type': 'application/json' } },
      (response) => {
        response.resume()
        resolve(response.statusCode ?? 0)
      },
    )

    outgoing.on('error', reject)
    outgoing.end('{}')
  })

const serversIn = async (path: string): Promise<Record<string, ServerEntry>> =>
  (JSON.parse(await readFile(path, 'utf8')) as { mcpServers: Record<string, ServerEntry> })
    .mcpServers

describe('GatewayHost', () => {
  let dir = ''
  let host: GatewayHost
  let registry: ConnectorRegistry
  const released = vi.fn<(launch: Launch) => void>()
  const ended = vi.fn<(conversationId: string) => void>()
  const idled = vi.fn<(conversationId: string) => void>()
  const asked: Launch[] = []

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'gateway-host-'))
    registry = new ConnectorRegistry(
      {
        connectors: [
          connector('everywhere'),
          connector('only-a', { mode: 'only', projects: ['/p/a'] }),
          connector('not-b', { mode: 'only', projects: ['/p/a', '/p/c'] }),
        ],
        types: [],
        googleClientId: null,
      },
      new JsonFile<StoredConnectors>(join(dir, 'connectors.json')),
    )
    const live = {
      gatewayServer: (launch: Launch) => {
        asked.push(launch)

        return server
      },
    } as unknown as LiveConnector

    host = new GatewayHost(registry, () => live, join(dir, 'configs'), '0', {
      release: released,
      idle: idled,
      endConversation: ended,
    })
    await host.start()
  })

  afterEach(async () => {
    await host.stop()
    await rm(dir, { recursive: true, force: true })
    released.mockClear()
    ended.mockClear()
    idled.mockClear()
    asked.length = 0
  })

  it('у процесса свой файл - только видимые в его проекте коннекторы, права 600', async () => {
    const a = (await host.open('/p/a'))!
    const b = (await host.open('/p/b'))!

    expect(Object.keys(await serversIn(a.path))).toEqual(['everywhere', 'only-a', 'not-b'])
    expect(Object.keys(await serversIn(b.path))).toEqual(['everywhere'])
    expect((await stat(a.path)).mode & 0o777).toBe(0o600)
  })

  it('без вопроса - уведомления целиком и только чтение самой IDE, у выключенного - ничего', async () => {
    await registry.add(
      blankConnector({ id: 'n', kind: 'notifications', label: '', serverName: 'notifications' }),
    )
    await registry.add(
      blankConnector({ id: 'w', kind: 'workstation', label: '', serverName: 'workstation' }),
    )

    const allowed = (await host.open('/p/a'))!.allowed

    expect(allowed).toContain('mcp__notifications')
    expect(allowed).toContain('mcp__workstation__list_queues')
    expect(allowed.filter((rule) => rule.startsWith('mcp__everywhere'))).toEqual([])
    expect(allowed).not.toContain('mcp__workstation__start_scenario')
    expect(allowed).not.toContain('mcp__workstation')

    await registry.update('w', { enabled: false })
    expect((await host.open('/p/a'))!.allowed.some((rule) => rule.includes('workstation'))).toBe(
      false,
    )
  })

  it('Walkthrough - только там, где видны и включены Computer Use и Browser, и без вопроса', async () => {
    const names = async (path: string) =>
      Object.keys(await serversIn((await host.open(path))!.path))

    await registry.add(
      blankConnector({ id: 'wt', kind: 'walkthrough', label: 'Voice', serverName: 'walkthrough' }),
    )
    await registry.add(
      blankConnector({ id: 'cu', kind: 'computer', label: 'Mac', serverName: 'computer' }),
    )
    expect(await names('/p/a')).not.toContain('walkthrough')

    await registry.add({
      ...blankConnector({
        id: 'br',
        kind: 'browser',
        label: 'Chrome',
        serverName: 'browser-chrome',
      }),
      availability: { mode: 'only', projects: ['/p/a'] },
    })

    const a = (await host.open('/p/a'))!

    expect(Object.keys(await serversIn(a.path))).toContain('walkthrough')
    // ADR 0138: без вопроса - подсветка, вопросы, ожидание; кусок показа нажимает и спрашивается.
    expect(a.allowed).toContain('mcp__walkthrough__highlight')
    expect(a.allowed).toContain('mcp__walkthrough__ask')
    expect(a.allowed).not.toContain('mcp__walkthrough')
    expect(a.allowed).not.toContain('mcp__walkthrough__show')
    expect(await names('/p/b')).not.toContain('walkthrough')

    await registry.update('cu', { enabled: false })
    expect(await names('/p/a')).not.toContain('walkthrough')
  })

  it('ключ у каждого процесса свой: по нему шлюз знает и проект, и сам процесс', async () => {
    const first = (await host.open('/p/a'))!
    const second = (await host.open('/p/a'))!
    const one = (await serversIn(first.path))['everywhere']!
    const two = (await serversIn(second.path))['everywhere']!

    expect(one.headers['Authorization']).not.toBe(two.headers['Authorization'])
    expect(await status(one)).not.toBe(404)
    expect(await status(two)).not.toBe(404)
    expect(new Set(asked.map((launch) => launch.id)).size).toBe(2)
  })

  it('ключ процесса проекта b не открывает коннектор, выключенный в b', async () => {
    const b = (await host.open('/p/b'))!
    const everywhere = (await serversIn(b.path))['everywhere']!

    expect(
      await status({ ...everywhere, url: everywhere.url.replace('everywhere', 'not-b') }),
    ).toBe(404)
  })

  it('выключенный в проекте коннектор шлюз не отдаёт и уже поднятому процессу', async () => {
    const servers = await serversIn((await host.open('/p/a'))!.path)

    expect(await status(servers['not-b']!)).not.toBe(404)
    await registry.update('everywhere', { availability: { mode: 'only', projects: ['/p/b'] } })
    expect(await status(servers['everywhere']!)).toBe(404)
  })

  it('процесс кончился - ключ больше не принимается, файл стёрт, процессы команд отпущены', async () => {
    const launch = (await host.open('/p/a'))!
    const servers = await serversIn(launch.path)

    launch.release()

    expect(await status(servers['everywhere']!)).toBe(401)
    expect(released).toHaveBeenCalledOnce()
    await vi.waitFor(async () => expect(await stat(launch.path).catch(() => null)).toBeNull())
  })

  it('ключ без файла (Codex): серверы и ключ - в памяти, на диске ничего, ключ работает', async () => {
    const launch = host.openInMemory('/p/a')!
    const everywhere = launch.servers.find((entry) => entry.name === 'everywhere')!
    const entry = { url: everywhere.url, headers: { Authorization: `Bearer ${launch.token}` } }

    expect(launch.servers.map((item) => item.name)).toEqual(['everywhere', 'only-a', 'not-b'])
    expect(await readdir(join(dir, 'configs')).catch(() => [])).toEqual([])
    expect(await status(entry)).not.toBe(404)

    launch.release()

    expect(await status(entry)).toBe(401)
    expect(released).toHaveBeenCalledOnce()
    expect(host.openInMemory('/p/none-visible')?.servers.map((item) => item.name)).toEqual([
      'everywhere',
    ])
  })

  it('процесс назван разговором: шлюз видит разговор и папку, конец разговора - после процесса', async () => {
    const launch = (await host.open('/p/a'))!
    const servers = await serversIn(launch.path)

    launch.own({ conversationId: 'tab-7', workDir: '/worktrees/a', provider: 'codex' })
    expect(await status(servers['everywhere']!)).not.toBe(404)
    expect(asked.at(-1)).toMatchObject({
      projectPath: '/p/a',
      workDir: '/worktrees/a',
      conversationId: 'tab-7',
      provider: 'codex',
    })

    launch.release()
    expect(released).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: 'tab-7', released: true }),
    )
    expect(ended).not.toHaveBeenCalled()

    launch.end()
    expect(ended).toHaveBeenCalledWith('tab-7')
  })

  it('работа разговора встала - коннекторы узнают разговор, и после конца процесса тоже', async () => {
    const launch = (await host.open('/p/a'))!

    launch.own({ conversationId: 'tab-7', workDir: '/p/a', provider: 'codex' })
    launch.idle()
    launch.release()
    launch.idle()

    expect(idled.mock.calls).toEqual([['tab-7'], ['tab-7']])
    expect(ended).not.toHaveBeenCalled()
  })

  it('конец разговора и простой без названного разговора - ничего', async () => {
    const launch = (await host.open('/p/a'))!

    launch.idle()
    launch.end()
    expect(idled).not.toHaveBeenCalled()
    expect(ended).not.toHaveBeenCalled()
  })
  it('процесс с допуском видит только выданный сервер, мимо проектов, и ничего больше', async () => {
    await registry.add(
      blankConnector({ id: 'n', kind: 'notifications', label: '', serverName: 'notifications' }),
    )
    const grant = {
      tools: new Map([['only-a', ['open', 'snapshot']]]),
      pin: { browserProfile: 'Work', hosts: ['outlook.office.com'] },
    }
    const launch = host.openGrantedInMemory('/data/calendar/Calendar', grant)!
    const servers = claudeMcpConfig(launch.servers, launch.token).mcpServers

    expect(Object.keys(servers)).toEqual(['only-a'])
    expect(launch.allowed).toEqual(['mcp__only-a__open', 'mcp__only-a__snapshot'])
    expect(await status(servers['only-a']!)).not.toBe(404)
    expect(asked.at(-1)?.grant?.pin.browserProfile).toBe('Work')

    const other = {
      ...servers['only-a']!,
      url: servers['only-a']!.url.replace('only-a', 'everywhere'),
    }

    expect(await status(other)).toBe(404)
  })

  it('выключенный коннектор по допуску не выдаётся', async () => {
    await registry.update('only-a', { enabled: false })

    const grant = {
      tools: new Map([['only-a', ['open']]]),
      pin: { browserProfile: null, hosts: [] },
    }

    expect(host.openGrantedInMemory('/data/calendar/Calendar', grant)).toBeNull()
  })
})
