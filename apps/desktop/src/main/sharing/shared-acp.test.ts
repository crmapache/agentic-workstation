import { rm, mkdir, mkdtemp, readdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { KIMI_CAPABILITIES } from '@shared/panel-capabilities'
import { sharedAccountId } from '@shared/shared-account'

import { readConfig } from '@agentic-workstation/relay/config'
import { createRelay } from '@agentic-workstation/relay/server'

import type { StoredAcpAccount } from '../acp/acp-account'
import { AcpPanel } from '../acp/acp-panel'
import { kimiAgent } from '../kimi/kimi-agent'
import { JsonFile } from '../storage/json-file'
import type { StoredPanel } from '../agents/panel/panel-state'
import { ConnectorGateway } from '../connectors/gateway/gateway'
import { ORDINARY_POLICIES } from '../project-harness/__fixtures__/ordinary'
import { callsOf, fakeCalls, installFakeAgent } from '../providers/acp/__fixtures__/fake-acp-agent'
import { parseAcpRequest } from './acp-request'
import { startPair } from './__fixtures__/live-pair'
import { HandsDesk } from './hands/hands-desk'
import { HANDS_SERVER } from './hands/hands-server'
import { AcpMeter } from './host/acp-meter'
import { acpRecipe } from './host/acp-recipe'
import { emptyRoot } from './host/empty-dirs'
import { HostProcess } from './host/host-process'
import { mouthTo } from './host/tunnel-mouth'

/**
 * Kimi Code на чужом аккаунте целиком, кроме самой модели: настоящие релей, туннель, шлюз, руки и
 * панель гостя, у которого CLI нет вовсе; у хозяина - поддельный `kimi acp` с настоящим рецептом.
 */
const WAIT = { timeout: 10_000, interval: 40 }

let dir = ''
let project = ''
const cleanups: (() => unknown)[] = []

beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'aw-shared-acp-')))
  project = join(dir, 'project')
  await mkdir(project)
  await installFakeAgent(dir)
  // Своя папка Kimi у хозяина - со входом.
  await mkdir(join(dir, 'own', 'credentials'), { recursive: true })
  await writeFile(join(dir, 'own', 'config.toml'), 'model = "k3"\n')
  await writeFile(join(dir, 'own', 'credentials', 'host.json'), '{"access_token":"x"}')
})

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
  for (const name of await readdir(join(dir, 'homes')).catch(() => [])) {
    await rm(emptyRoot(join(dir, 'homes', name)), { recursive: true, force: true })
  }
  await rm(dir, { recursive: true, force: true })
})

const startHost = async () => {
  const relay = createRelay(
    { ...readConfig({}), staticDir: '', logLevel: 'silent' },
    () => undefined,
  )
  const url = `ws://127.0.0.1:${await relay.listen(0)}`

  cleanups.push(() => relay.close())

  const pair = await startPair(url, 'kimi', async (start) => {
    const request = parseAcpRequest(start.request)
    const mouth = request.gateway ? await mouthTo(start, 'gateway') : null
    const recipe = await acpRecipe({
      provider: 'kimi',
      cli: { binary: join(dir, 'kimi'), version: '2.7.0', env: {} },
      ownHome: join(dir, 'own'),
      root: join(dir, 'homes', start.key.id),
      request,
      gateway: {
        entries: (request.gateway?.servers ?? []).map((name) => ({
          name,
          url: `http://127.0.0.1:${mouth?.port ?? 0}/mcp/${name}`,
        })),
        token: request.gateway?.token ?? '',
        ports: mouth ? [mouth.port] : [],
      },
    })
    const meter = new AcpMeter()

    // Поддельный агент - скрипт Node с журналом рядом: песочнице настоящего Kimi такого не надо.
    new HostProcess(
      start.channel,
      {
        ...recipe,
        command: { file: process.execPath, args: [join(dir, 'kimi'), 'acp'] },
        sandbox: { ...recipe.sandbox, writable: ['/'], programs: [process.execPath] },
      },
      {
        onAgent: (message) => {
          const spent = meter.read(message)

          if (spent) start.spend(spent)
        },
      },
    )
  })

  cleanups.push(() => pair.stop())

  return pair
}

const startGuest = async (pair: Awaited<ReturnType<typeof startHost>>) => {
  const root = join(dir, 'guest-kimi')
  const panel = await AcpPanel.load(
    new JsonFile<StoredPanel>(join(dir, 'kimi.json')),
    { onState: () => undefined, onFeed: () => undefined, onCall: () => undefined },
    {
      agent: { ...kimiAgent(root), locate: () => Promise.resolve(null) },
      capabilities: KIMI_CAPABILITIES,
      root,
      harness: ORDINARY_POLICIES,
      version: '0.0.0',
      accountFile: new JsonFile<StoredAcpAccount>(join(root, 'account.json')),
    },
  )
  const owners = new Map<string, string>()
  const desks: HandsDesk[] = []
  const gateway = new ConnectorGateway<{ token: string }>(
    {
      authorize: (token) => (owners.has(token) ? { token } : null),
      resolve: (name, { token }) =>
        name === HANDS_SERVER ? (desks[0]?.serverOf(owners.get(token) ?? null) ?? null) : null,
    },
    '0',
  )
  let tokens = 0
  const desk = new HandsDesk(join(dir, 'data'), () => {
    tokens += 1

    const token = `guest-gateway-token-${tokens}`

    owners.set(token, '')

    return {
      servers: [{ name: HANDS_SERVER, url: gateway.urlOf(HANDS_SERVER) ?? '' }],
      token,
      allowed: [`mcp__${HANDS_SERVER}`],
      own: ({ conversationId }) => void owners.set(token, conversationId),
      release: () => undefined,
      idle: () => undefined,
      end: () => undefined,
    }
  })

  desks.push(desk)
  await gateway.start()
  cleanups.push(() => gateway.stop())
  cleanups.push(() => panel.shutdown())
  panel.sharing.desk = desk
  panel.sharing.accounts.attach({
    joined: () => pair.guest.joined(),
    openAgent: (id, request, ports) => pair.guest.openAgent(id, request, ports),
  })
  panel.sharing.changed()
  await panel.selectAccount(sharedAccountId(pair.id))
  await vi.waitFor(() => expect(panel.getState().models.length).toBeGreaterThan(0), WAIT)

  const id = await panel.openConversation(project, {})

  return { panel, id, runtime: panel.runtime(id) }
}

const feedText = (runtime: ReturnType<AcpPanel['runtime']>) =>
  JSON.stringify(runtime.feed.builder.items)

describe('Kimi Code на чужом аккаунте', { timeout: 40_000 }, () => {
  it('без своего CLI: модели хозяина, команда - у гостя и только с его «да» на настоящий вызов', async () => {
    const pair = await startHost()
    const { panel, runtime } = await startGuest(pair)

    expect(panel.getState()).toMatchObject({
      cli: 'found',
      accounts: { current: sharedAccountId(pair.id) },
      models: [{ value: 'k3' }, { value: 'k3-turbo' }],
    })

    await runtime.send({ text: 'use your hands', images: [] })
    await vi.waitFor(() => expect(runtime.held).toHaveLength(1), WAIT)

    const [question] = runtime.held

    // Вопрос агента нёс одно имя, а человек видит команду, которая исполнится.
    expect(question?.pending).toMatchObject({ kind: 'permission' })
    expect(feedText(runtime)).toContain('"command":"echo from-guest"')

    runtime.respond(question?.pending.requestId ?? '', {
      kind: 'permission',
      decision: { behavior: 'allow' },
    })
    await vi.waitFor(() => expect(runtime.meta.status).toBe('idle'), WAIT)

    expect(feedText(runtime)).toContain('It said:')
    expect(feedText(runtime)).toContain('from-guest')
    expect(feedText(runtime)).not.toContain('mcp__hands__')
    expect(pair.host.view().shared[0]?.today.turns).toBe(1)
  })

  it('папка, серверы и указания сессии - от хозяина, вход - ссылкой на его, путей его гость не видит', async () => {
    const pair = await startHost()
    const { runtime } = await startGuest(pair)

    await runtime.send({ text: 'hello', images: [] })
    await vi.waitFor(() => expect(runtime.meta.outcome).toBe('done'), WAIT)

    const created = callsOf(await fakeCalls(dir), 'session/new').at(-1)?.params ?? {}
    const home = join(dir, 'homes', pair.id)

    // Папку модель видит и может назвать: имени хозяина в ней нет.
    expect(String(created['cwd']).startsWith(emptyRoot(home))).toBe(true)
    if (process.platform === 'darwin') expect(emptyRoot(home)).not.toContain(dir)
    expect(JSON.stringify(created['mcpServers'])).toMatch(
      /"name":"hands","url":"http:\/\/127\.0\.0\.1:\d+\/mcp\/hands"/,
    )

    const profiles = await readdir(join(home, 'kimi'))
    const texts = await Promise.all(
      profiles.map((name) => readFile(join(home, 'kimi', name, 'agents', 'agent.md'), 'utf8')),
    )
    const profile = texts.find((text) => text.includes(project)) ?? ''

    expect(profile).toContain('- "mcp__*"')
    expect(profile).not.toMatch(/- "(Bash|Read|Write|Edit|FetchURL|Agent)"/)
    expect(
      await readFile(join(home, 'kimi', profiles[0] ?? '', 'credentials', 'host.json'), 'utf8'),
    ).toContain('access_token')
    expect(feedText(runtime)).not.toContain(home)
  })

  it('отказ человека не выполняет команду, и агент это узнаёт', async () => {
    const pair = await startHost()
    const { runtime } = await startGuest(pair)

    await runtime.send({ text: 'use your hands', images: [] })
    await vi.waitFor(() => expect(runtime.held).toHaveLength(1), WAIT)

    const [question] = runtime.held

    runtime.respond(question?.pending.requestId ?? '', {
      kind: 'permission',
      decision: { behavior: 'deny', message: '' },
    })
    await vi.waitFor(() => expect(runtime.meta.status).toBe('idle'), WAIT)

    expect(feedText(runtime)).toContain('The user refused this call')
  })
})
