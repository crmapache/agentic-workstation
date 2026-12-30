import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

import { it, expect, describe, afterEach } from 'vitest'

import type { SharingView, ShareRequest } from '@shared/sharing'

import { readConfig } from '@agentic-workstation/relay/config'
import { createRelay } from '@agentic-workstation/relay/server'

import type { JsonFile } from '../storage/json-file'
import type { HostAgentStart } from './host-desk'
import type { SharingDeps } from './sharing-service'
import { SharingService } from './sharing-service'
import type { StoredSharing } from './store/sharing-state'
import type { ChannelClose } from './wire/channels'
import { TunnelMouth } from './wire/tunnel'

/** Две IDE и настоящий релей (apps/relay) на свободном порту; агент у хозяина - подделка-эхо. */

const cleanups: (() => Promise<unknown> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

const REQUEST: ShareRequest = {
  provider: 'codex',
  accountId: '',
  label: 'Dima',
  days: null,
  dailyTokens: null,
}

const OFFERS = [{ provider: 'codex' as const, accountId: '', name: '', plan: '' }]

const vault = {
  available: () => true,
  seal: (plain: Buffer) => plain.toString('base64'),
  open: (sealed: string) => Buffer.from(sealed, 'base64'),
}

const memoryFile = () => {
  let saved = ''

  return {
    read: () => Promise.resolve(saved ? (JSON.parse(saved) as unknown) : null),
    write: (value: StoredSharing) => {
      saved = JSON.stringify(value)

      return Promise.resolve()
    },
    text: () => saved,
  }
}

const startRelay = async () => {
  const relay = createRelay(
    { ...readConfig({}), staticDir: '', logLevel: 'silent' },
    () => undefined,
  )
  const port = await relay.listen(0)

  cleanups.push(() => relay.close())

  return `ws://127.0.0.1:${port}`
}

const ide = async (
  relayUrl: string,
  label: string,
  file = memoryFile(),
  extra: Partial<SharingDeps> = {},
) => {
  const clock = { shift: 0 }
  const starts: HostAgentStart[] = []
  const views: SharingView[] = []
  const service = await SharingService.load({
    file: file as unknown as JsonFile<StoredSharing>,
    vault,
    relayUrl,
    machine: () => ({ label, app: '1.0.0' }),
    startAgent: (start) => {
      starts.push(start)
      start.channel.listen({
        onData: (bytes) => start.channel.write(Buffer.from(`echo ${bytes.toString()}`)),
        onClose: () => undefined,
      })

      return Promise.resolve()
    },
    offers: () => OFFERS,
    onView: (view) => void views.push(view),
    now: () => Date.now() + clock.shift,
    beatMs: 40,
    ...extra,
  })

  cleanups.push(() => service.shutdown())

  return { service, starts, clock, file, views }
}

const until = (check: () => unknown) => expect.poll(check, { timeout: 4000, interval: 20 })

/** Хозяин выпустил ключ, гость его вставил и вошёл. */
const joined = async (request: Partial<ShareRequest> = {}, extra: Partial<SharingDeps> = {}) => {
  const relay = await startRelay()
  const host = await ide(relay, 'Host Mac', memoryFile(), extra)
  const guest = await ide(relay, 'Guest PC')
  const { key } = await host.service.share({ ...REQUEST, ...request })

  expect((await guest.service.join(key)).fault).toBeNull()
  await until(() => guest.service.view().joined[0]?.state).toBe('online')

  const id = guest.service.view().joined[0]?.id ?? ''
  const agent = (ports = {}) => {
    const channel = guest.service.openAgent(id, { provider: 'codex' }, ports)
    const got: string[] = []
    const closed: ChannelClose[] = []

    channel?.listen({
      onData: (bytes) => void got.push(bytes.toString()),
      onClose: (close) => void closed.push(close),
    })

    return { channel, got, closed }
  }

  return { relay, host, guest, key, id, agent }
}

describe('SharingService', () => {
  it('свои аккаунты для вида спрашивают у панели, а она - чужие ключи: круга нет', async () => {
    const box: { service: SharingService | null } = { service: null }

    box.service = await SharingService.load({
      file: memoryFile() as unknown as JsonFile<StoredSharing>,
      vault,
      relayUrl: 'ws://127.0.0.1:9',
      machine: () => ({ label: 'x', app: '1' }),
      startAgent: () => Promise.resolve(),
      // Так отвечает панель: её аккаунты - это и чужие по ключам.
      offers: () => {
        box.service?.joined()

        return []
      },
      onView: () => undefined,
    })

    expect(box.service.view()).toMatchObject({ offers: [], joined: [] })
  })

  it('ключ выпущен, вставлен, агент отвечает; хозяин видит гостя и расход', async () => {
    const { host, guest, id, agent } = await joined()
    const { channel, got } = agent()

    channel?.write(Buffer.from('hi'))
    await until(() => got).toEqual(['echo hi'])
    host.starts[0]?.spend({ turns: 1, tokens: 500 })

    expect(host.service.view().shared[0]).toMatchObject({
      id,
      label: 'Dima',
      state: 'online',
      guest: { label: 'Guest PC' },
      today: { turns: 1, tokens: 500 },
    })
    expect(guest.service.view().joined[0]).toMatchObject({
      provider: 'codex',
      hostLabel: 'Host Mac',
    })
  })

  it('негодный, повторный и свой ключ не вставить, на второй компьютер - тоже', async () => {
    const { relay, host, guest, key } = await joined()

    expect((await guest.service.join('hello')).fault).toBe('not-a-key')
    expect((await guest.service.join(key.slice(0, -3))).fault).toBe('broken')
    expect((await guest.service.join(key)).fault).toBe('known')
    expect((await host.service.join(key)).fault).toBe('own')

    const second = await ide(relay, 'Another PC')

    expect((await second.service.join(key)).fault).toBeNull()
    await until(() => second.service.view().joined[0]?.state).toBe('taken')
  })

  it('отзыв обрывает работу и остаётся в силе после перезапуска обеих IDE', async () => {
    const { relay, host, guest, id, agent } = await joined()
    const { closed } = agent()

    await until(() => host.starts.length).toBe(1)
    await host.service.revoke(id)
    await until(() => closed[0]?.reason).toBe('revoked')
    await until(() => guest.service.view().joined[0]?.state).toBe('revoked')
    expect(agent().channel).toBeNull()

    await host.service.shutdown()
    await guest.service.shutdown()
    await ide(relay, 'Host Mac', host.file)

    const back = await ide(relay, 'Guest PC', guest.file)

    await until(() => back.service.view().joined[0]?.state).toBe('revoked')
  })

  it('пауза гасит работу и не даёт начать новую, снятая - пускает', async () => {
    const { host, id, agent } = await joined()
    const first = agent()

    await until(() => host.starts.length).toBe(1)
    await host.service.setPaused(id, true)
    await until(() => first.closed[0]?.reason).toBe('paused')

    const second = agent()

    await until(() => second.closed[0]?.reason).toBe('paused')
    expect(host.starts).toHaveLength(1)
    await host.service.setPaused(id, false)
    agent()
    await until(() => host.starts.length).toBe(2)
  })

  it('дневной потолок закрывает новую работу до завтра', async () => {
    const { host, agent } = await joined({ dailyTokens: 100 })

    agent()
    await until(() => host.starts.length).toBe(1)
    host.starts[0]?.spend({ turns: 1, tokens: 100 })
    expect(host.service.view().shared[0]?.state).toBe('spent')

    const refused = agent()

    await until(() => refused.closed[0]?.reason).toBe('spent')
    host.clock.shift = 24 * 60 * 60_000
    expect(host.service.view().shared[0]).toMatchObject({
      today: { turns: 0, tokens: 0 },
      month: { turns: 1, tokens: 100 },
      total: { turns: 1, tokens: 100 },
    })
  })

  it('расход по дням переживает перезапуск IDE, а через 30 дней остаётся только во «всего»', async () => {
    const { relay, host, agent } = await joined()

    agent()
    await until(() => host.starts.length).toBe(1)
    host.starts[0]?.spend({ turns: 1, tokens: 100 })
    await host.service.shutdown()

    const back = await ide(relay, 'Host Mac', host.file)

    back.clock.shift = 29 * 24 * 60 * 60_000
    expect(back.service.view().shared[0]?.month.tokens).toBe(100)
    back.clock.shift = 31 * 24 * 60 * 60_000
    expect(back.service.view().shared[0]).toMatchObject({
      month: { turns: 0, tokens: 0 },
      total: { turns: 1, tokens: 100 },
    })
  })

  it('срок вышел - гость узнаёт об этом сразу', async () => {
    const { host, guest, agent } = await joined({ days: 7 })
    const { closed } = agent()

    await until(() => host.starts.length).toBe(1)
    host.clock.shift = 7 * 24 * 60 * 60_000
    await until(() => guest.service.view().joined[0]?.state).toBe('expired')
    expect(closed[0]?.reason).toBe('expired')
  })

  it('хозяин перезапустил IDE - гость возвращается сам, ключ в файле только запечатанным', async () => {
    const { relay, host, guest, key } = await joined()

    await host.service.shutdown()
    expect(host.file.text()).not.toContain(key.slice(8, 40))

    const back = await ide(relay, 'Host Mac', host.file)

    guest.service.retry(guest.service.view().joined[0]?.id ?? '')
    await until(() => back.service.view().shared[0]?.state).toBe('online')
  })

  it('агент доходит до названной службы гостя и только до неё', async () => {
    const { host, agent } = await joined()
    const service = createServer((_request, response) => response.end('gateway'))

    await new Promise<void>((resolve) => service.listen(0, '127.0.0.1', resolve))
    cleanups.push(() => void service.close())
    agent({ gateway: (service.address() as AddressInfo).port })
    await until(() => host.starts.length).toBe(1)

    const start = host.starts[0]
    const [gateway, hands] = await Promise.all([
      TunnelMouth.open(() => start?.tunnel('gateway') ?? null),
      TunnelMouth.open(() => start?.tunnel('hands') ?? null),
    ])

    cleanups.push(
      () => gateway.close(),
      () => hands.close(),
    )

    const answer = await fetch(`http://127.0.0.1:${gateway.port}/`)

    expect(await answer.text()).toBe('gateway')
    await expect(fetch(`http://127.0.0.1:${hands.port}/`)).rejects.toThrow()
  })

  it('отзыв и привязка к компьютеру - на диске сразу, а не через секунду', async () => {
    const { host, id } = await joined()

    expect(host.file.text()).toContain('"guest":{"address"')
    await host.service.revoke(id)

    const saved = JSON.parse(host.file.text()) as StoredSharing

    expect(saved).toMatchObject({ shared: [], revoked: [id] })
  })

  it('срок вышел, пока гость без связи: его работа гаснет, а не ждёт его возвращения', async () => {
    const { host, guest, agent } = await joined({ days: 1 })

    agent()
    await until(() => host.starts.length).toBe(1)
    await guest.service.shutdown()
    host.clock.shift = 25 * 60 * 60_000

    await until(() => host.starts[0]?.channel.isOpen).toBe(false)
    expect(host.starts[0]?.refusal()).not.toBeNull()
  })

  it('гость убрал ключ: хозяин гасит работу сразу, панели гостя узнают, книга пуста', async () => {
    const { host, guest, id, agent } = await joined()

    agent()
    await until(() => host.starts.length).toBe(1)

    const before = guest.views.length

    await guest.service.leave(id)

    await until(() => host.starts[0]?.channel.isOpen).toBe(false)
    await until(() => guest.views.length).toBeGreaterThan(before)
    expect(guest.views.at(-1)?.joined).toEqual([])
    expect(JSON.parse(guest.file.text())).toMatchObject({ joined: [], secrets: {} })
  })

  it('пауза и её конец видны гостю без единого запроса', async () => {
    const { host, guest, id } = await joined()

    await host.service.setPaused(id, true)
    await until(() => guest.service.joined()[0]?.state).toBe('paused')
    await host.service.setPaused(id, false)
    await until(() => guest.service.joined()[0]?.state).toBe('online')
  })

  it('в аккаунт вошёл другой человек: ключ на паузе, пока хозяин не решит заново', async () => {
    const owner = { who: 'max' }
    const { host, id, agent } = await joined({}, { whoIs: () => Promise.resolve(owner.who) })

    agent()
    await until(() => host.starts.length).toBe(1)
    owner.who = 'work'

    const { closed } = agent()

    await until(() => closed[0]?.reason).toMatch(/Another account is signed in/)
    expect(host.starts).toHaveLength(1)
    expect(host.starts[0]?.channel.isOpen).toBe(false)
    expect(host.service.view().shared[0]).toMatchObject({ state: 'paused', replaced: true })

    await host.service.setPaused(id, false)
    agent()
    await until(() => host.starts.length).toBe(2)
    expect(host.service.view().shared[0]).toMatchObject({ replaced: false })
  })

  it('сбой у хозяина - общими словами: путей его компьютера гость не видит', async () => {
    const { agent } = await joined(
      {},
      {
        startAgent: () => Promise.reject(new Error("ENOENT: open '/Users/host/.codex/auth.json'")),
      },
    )
    const { closed } = agent()

    await until(() => closed).toEqual([
      { reason: 'The shared account did not start on the other computer.', code: null },
    ])
  })

  it('ключ выпускается только на аккаунт из списка', async () => {
    const relay = await startRelay()
    const host = await ide(relay, 'Host')

    await expect(host.service.share({ ...REQUEST, accountId: 'gone' })).rejects.toThrow()
    expect(host.service.view().shared).toEqual([])
  })

  it('идущий ход за потолком дописывается с запасом, но не без конца', async () => {
    const { host, agent } = await joined({ dailyTokens: 1000 })
    const { closed } = agent()

    await until(() => host.starts.length).toBe(1)
    host.starts[0]?.spend({ turns: 0, tokens: 1100 })
    expect(host.starts[0]?.refusal()).toMatch(/daily limit/)
    expect(host.starts[0]?.channel.isOpen).toBe(true)

    host.starts[0]?.spend({ turns: 0, tokens: 200 })
    await until(() => closed[0]?.reason).toBe('spent')
  })

  it('книга не записалась - ключа не остаётся: второй раз его не показать', async () => {
    const relay = await startRelay()
    const file = memoryFile()
    const host = await ide(relay, 'Host', file)
    const { write } = file

    file.write = () => Promise.reject(new Error('ENOSPC'))
    await expect(host.service.share(REQUEST)).rejects.toThrow('ENOSPC')
    file.write = write
    await host.service.share(REQUEST)

    expect(host.service.view().shared).toHaveLength(1)
  })
})
