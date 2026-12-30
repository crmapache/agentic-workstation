import { it, expect, describe, afterEach } from 'vitest'

import type { LivePicture } from '@agentic-workstation/live-view/view'

import { BrowserAgent } from './browser-agent'
import { BrowserLive, SWITCH_QUIET_MS } from './browser-live'
import { whileShooting } from './while-shooting'
import { callOf, FakeHub } from './__fixtures__/fake-hub'

const agents: BrowserAgent[] = []

const setup = () => {
  const hub = new FakeHub()
  const timers: { run: () => void; ms: number }[] = []
  let now = 1000
  const live = new BrowserLive({
    now: () => now,
    timer: (run, ms) => {
      const entry = { run, ms }

      timers.push(entry)

      return () => {
        if (timers.includes(entry)) timers.splice(timers.indexOf(entry), 1)
      }
    },
  })

  hub.connect('work', 'Work')

  const agent = new BrowserAgent(hub, { live, now: () => now })
  const pictures: LivePicture[] = []
  const call = callOf('p1', 'c1')
  const cast = (method: string) =>
    hub
      .calls('cdp')
      .filter((one) => one.params['method'] === method)
      .map((one) => ({ tabId: one.params['tabId'], params: one.params['params'] }))
  let mark = 0
  const frame = (tabId: number, size = 1600, sessionId = 1, isSame = false) => {
    if (!isSame) mark += 1

    hub.emit('work', {
      type: 'event',
      name: 'cdp-event',
      data: {
        tabId,
        method: 'Page.screencastFrame',
        params: {
          data: Buffer.from([mark]).toString('base64'),
          sessionId,
          metadata: { deviceWidth: size, deviceHeight: 900 },
        },
      },
    })
  }
  const open = (gapMs = 100) =>
    live.open('c1', { width: 960, gapMs: () => gapMs }, (picture) => pictures.push(picture))

  agents.push(agent)

  return {
    hub,
    live,
    agent,
    call,
    cast,
    frame,
    open,
    pictures,
    timers,
    pass: (ms: number) => {
      now += ms
    },
  }
}

afterEach(async () => {
  await Promise.all(agents.splice(0).map((agent) => agent.dispose()))
})

describe('BrowserLive', () => {
  it('никто не смотрит - трансляции нет; смотрят - идёт вкладка разговора', async () => {
    const { agent, call, cast, open, frame, pictures, live } = setup()
    const page = await agent.open(call, 'https://renfe.com/')

    expect(cast('Page.startScreencast')).toEqual([])
    expect(live.look('c1')).toMatchObject({ host: 'renfe.com' })

    const close = open()

    expect(cast('Page.startScreencast')).toMatchObject([
      { tabId: page.tab.tabId, params: { format: 'jpeg', maxWidth: 960 } },
    ])
    frame(page.tab.tabId)
    expect(pictures).toEqual([{ jpeg: Buffer.from([1]), pointer: null }])

    const before = cast('Page.stopScreencast').length

    close()
    expect(cast('Page.stopScreencast')).toHaveLength(before + 1)
  })

  it('«дальше» Chrome получает не чаще, чем просят', async () => {
    const { agent, call, cast, open, frame, timers } = setup()
    const page = await agent.open(call, 'https://renfe.com/')

    open(100)
    frame(page.tab.tabId, 1600, 1)
    frame(page.tab.tabId, 1600, 2)
    frame(page.tab.tabId, 1600, 3)

    expect(cast('Page.screencastFrameAck')).toHaveLength(1)
    expect(timers.map(({ ms }) => ms)).toEqual([100, 200])
  })

  it('кадр снимка модели в окошко не попадает, а такой же, как всегда, - попадает', async () => {
    const { agent, call, open, frame, pictures } = setup()
    const page = await agent.open(call, 'https://renfe.com/')

    open()
    frame(page.tab.tabId)
    await whileShooting(page.tab, async () => {
      frame(page.tab.tabId, 640)
      frame(page.tab.tabId)
      await Promise.resolve()
    })
    expect(pictures).toHaveLength(2)

    // Окно Chrome правда стало уже: снимка нет - кадр настоящий.
    frame(page.tab.tabId, 640)
    expect(pictures).toHaveLength(3)
  })

  it('страница перерисовалась, а на вид та же - второй раз кадр не идёт, но Chrome отпущен', async () => {
    const { agent, call, cast, open, frame, pictures, pass } = setup()
    const page = await agent.open(call, 'https://renfe.com/')

    open()
    frame(page.tab.tabId)
    pass(200)
    frame(page.tab.tabId, 1600, 2, true)

    expect(pictures).toHaveLength(1)
    expect(cast('Page.screencastFrameAck')).toHaveLength(2)
  })

  it('первый кадр пришёлся на снимок - трансляция просится снова', async () => {
    const { agent, call, cast, open, frame, timers } = setup()
    const page = await agent.open(call, 'https://renfe.com/')

    open()
    await whileShooting(page.tab, async () => {
      frame(page.tab.tabId, 640)
      await Promise.resolve()
    })
    timers.at(-1)?.run()
    expect(cast('Page.startScreencast')).toHaveLength(2)
  })

  it('отладчик подключили заново - трансляция тоже заново', async () => {
    const { hub, agent, call, cast, open } = setup()
    const page = await agent.open(call, 'https://renfe.com/')

    open()
    hub.emit('work', {
      type: 'event',
      name: 'debugger-detached',
      data: { tabId: page.tab.tabId, reason: 'replaced' },
    })
    await agent.page(call)

    expect(cast('Page.startScreencast')).toHaveLength(2)
  })

  it('две вкладки одного разговора: окошко переходит, когда прежняя затихла', async () => {
    const { agent, call, cast, open, pass, timers } = setup()
    const first = await agent.open(call, 'https://renfe.com/')

    open()
    const second = await agent.open(call, 'https://iryo.eu/')

    expect(cast('Page.startScreencast').map(({ tabId }) => tabId)).toEqual([first.tab.tabId])

    pass(SWITCH_QUIET_MS)
    timers.at(-1)?.run()
    expect(cast('Page.startScreencast').at(-1)?.tabId).toBe(second.tab.tabId)
  })

  it('сессия кончилась - показывать нечего', async () => {
    const { agent, call, open, live } = setup()

    await agent.open(call, 'https://renfe.com/')

    const heard: string[] = []

    live.onChange((id) => heard.push(id))
    open()
    await agent.finishCall(call)

    expect(live.look('c1')).toBeNull()
    expect(heard).toContain('c1')
  })
})
