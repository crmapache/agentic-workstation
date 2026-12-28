import { it, expect, describe, afterEach } from 'vitest'

import type { AxNode } from './ax-snapshot'
import { BrowserAgent } from './browser-agent'
import { LiveTalk } from './live-talk'
import { snapshot } from './page-snapshot'
import { callOf, FakeHub } from './__fixtures__/fake-hub'

const agents: BrowserAgent[] = []

afterEach(async () => {
  await Promise.all(agents.splice(0).map((agent) => agent.dispose()))
})

type Row = [role: string, name: string, backend: number]

const tree = (title: string, rows: readonly Row[]) => ({
  nodes: [
    {
      nodeId: 'root',
      role: { value: 'RootWebArea' },
      name: { value: title },
      childIds: rows.map((_, index) => `n${index}`),
    },
    ...rows.map(([role, name, backend], index): AxNode => ({
      nodeId: `n${index}`,
      parentId: 'root',
      role: { value: role },
      name: { value: name },
      backendDOMNodeId: backend,
    })),
  ],
})

const trains = (count = 30): Row[] =>
  Array.from({ length: count }, (_, index) => [
    'button',
    `Train ${index} at 10:${index}`,
    index + 1,
  ])

/** Страница, чьё содержимое, документ и прокрутку меняет тест. */
const setup = () => {
  const hub = new FakeHub()
  const site = { rows: trains(), frame: [] as Row[], loader: 'doc-1', frameLoader: 'pay-1' }

  hub.connect('work', 'Work')
  hub.cdp.set('Page.getFrameTree', () => ({
    frameTree: {
      frame: { id: 'main', loaderId: site.loader },
      childFrames: [{ frame: { id: 'PAY', loaderId: site.frameLoader } }],
    },
  }))
  hub.cdp.set('DOM.describeNode', () => ({ node: { frameId: 'PAY' } }))
  hub.cdp.set('Accessibility.getFullAXTree', (params) =>
    params['frameId'] ? tree('Pay', site.frame) : tree('Trains', site.rows),
  )

  const talk = new LiveTalk()
  const agent = new BrowserAgent(hub, {
    talk,
    motion: { random: () => 0.5, sleep: () => Promise.resolve(), now: () => 0 },
  })
  const call = callOf('p1', 'tab-1')

  agents.push(agent)

  return { hub, site, talk, call, open: () => agent.open(call, 'https://trains.example/') }
}

const lineOf = (text: string, name: string) =>
  text.split('\n').find((line) => line.includes(`"${name}`)) ?? ''

describe('повторный снимок страницы (ADR 0301)', () => {
  it('без перемен - одна строка, с небольшой - только она, и ссылки прежние', async () => {
    const { site, open } = setup()
    const page = await open()
    const first = await snapshot(page)

    expect(first).toContain('Snapshot 1. To see only what changes later')
    expect(await snapshot(page, 1)).toBe(
      'Nothing changed on the page since snapshot 1: it and its refs still hold.',
    )

    site.rows[4] = ['button', 'Train 4 sold out', 5]

    const second = await snapshot(page, 1)

    expect(second).toMatch(/^Snapshot 2: only what changed since snapshot 1;/)
    expect(second.split('\n').slice(2)).toEqual([
      'at the top level of the page:',
      '~ - button "Train 4 sold out" [ref=e5]',
    ])
    expect(second.length).toBeLessThan(first.length / 2)
    // Дальше - от второго снимка: он уже у модели.
    expect(await snapshot(page, 2)).toMatch(/^Nothing changed on the page since snapshot 2/)
  })

  it('номер пропавшего узла другому не достаётся', async () => {
    const { site, open } = setup()
    const page = await open()

    await snapshot(page)
    site.rows = [...trains().slice(1), ['button', 'Newcomer', 900]]

    const text = await snapshot(page)

    expect(lineOf(text, 'Newcomer')).toContain('[ref=e31]')
    expect(text).not.toContain('[ref=e1]')
    expect(lineOf(text, 'Train 1 at')).toContain('[ref=e2]')
  })

  it('номер не назван (субагент в той же вкладке) или неизвестен - снимок целиком', async () => {
    const { open } = setup()
    const page = await open()
    const first = await snapshot(page)
    const subagent = await snapshot(page)

    expect(subagent).toContain('Train 29 at')
    expect(subagent.split('\n').slice(-30)).toEqual(first.split('\n').slice(-30))

    const unknown = await snapshot(page, 77)

    expect(unknown).toContain('Snapshot 77 is of another page or too old')
    expect(unknown).toContain('Train 29 at')
  })

  it('два читателя одной вкладки: каждый получает разницу со своим снимком', async () => {
    const { site, open } = setup()
    const page = await open()

    await snapshot(page)
    site.rows[0] = ['button', 'First changed', 1]
    await snapshot(page)
    site.rows[1] = ['button', 'Second changed', 2]

    const main = await snapshot(page, 1)
    const helper = await snapshot(page, 2)

    expect(main).toContain('First changed')
    expect(main).toContain('Second changed')
    expect(helper).not.toContain('First changed')
    expect(helper).toContain('Second changed')
  })

  it('история разговора сжата - снимок целиком, а ссылки те же', async () => {
    const { talk, call, open } = setup()
    const page = await open()

    await snapshot(page)
    talk.heard({
      conversationId: call.conversationId ?? '',
      upserts: [
        {
          kind: 'compact',
          id: 'c1',
          parentToolUseId: null,
          pending: false,
          startedAt: 0,
          trigger: 'auto',
          preTokens: 900_000,
          postTokens: 40_000,
          durationMs: 1,
        },
      ],
    })

    const text = await snapshot(page, 1)

    expect(text).toContain('this one is complete')
    expect(lineOf(text, 'Train 29 at')).toContain('[ref=e30]')
  })

  it('документ сменился - снимок целиком с новыми ссылками, старые не действуют', async () => {
    const { hub, site, open } = setup()
    const page = await open()

    await snapshot(page)
    site.loader = 'doc-2'
    hub.emit('work', {
      type: 'event',
      name: 'cdp-event',
      data: {
        tabId: page.tab.tabId,
        method: 'Page.frameNavigated',
        params: { frame: { id: 'main' } },
      },
    })

    const text = await snapshot(page, 1)

    expect(text).toContain('Snapshot 1 is of another page')
    expect(lineOf(text, 'Train 0 at')).toContain('[ref=e31]')
    expect(() => page.elementOf('e1')).toThrow(/Take a new snapshot/)
  })

  it('разница не короче полного текста или накопилась до него - снимок целиком', async () => {
    const { site, open } = setup()
    const page = await open()

    await snapshot(page)
    site.rows = trains().map(([role, name, node]) => [role, `${name} late`, node])

    const all = await snapshot(page, 1)

    expect(all).toMatch(/^Tab: /)
    expect(all).toContain('Snapshot 2. To see only')

    // Модель складывает снимок из разниц: сложнее полного он не должен становиться.
    const answers: string[] = []

    for (let step = 0; step < 30; step += 1) {
      site.rows[step] = ['button', `Step ${step} is on its way to the platform`, step + 1]
      answers.push(await snapshot(page, step + 2))
    }

    expect(answers[0]).toMatch(/^Snapshot 3: only what changed/)
    expect(answers.some((answer) => answer.startsWith('Tab: '))).toBe(true)
  })

  it('перемена внутри фрейма - под ним; фрейм с новым документом - новый номер', async () => {
    const { site, open } = setup()
    const page = await open()

    site.rows = [...trains(), ['Iframe', 'Card', 500]]
    site.frame = [
      ['textbox', 'Number', 601],
      ['button', 'Pay', 602],
    ]

    const first = await snapshot(page)

    expect(lineOf(first, 'Card')).toContain('[frame=f1]')
    site.frame = [
      ['textbox', 'Number', 601],
      ['button', 'Pay 20 EUR', 602],
    ]

    const pay = /\[ref=(f1e\d+)\]/.exec(lineOf(first, 'Pay'))?.[1]
    const second = await snapshot(page, 1)

    expect(second.split('\n').slice(2)).toEqual([
      `in ${lineOf(first, 'Card').replace('- ', '').replace(' [frame=f1]', '')}:`,
      `~ - button "Pay 20 EUR" [ref=${pay}]`,
    ])

    // Страница банка в том же iframe: узлы с теми же номерами - чужие.
    site.frameLoader = 'bank-1'

    const third = await snapshot(page)

    expect(lineOf(third, 'Card')).toContain('[frame=f2]')
    expect(third).not.toContain(`[ref=${pay}]`)
  })

  it('обрезанный снимок: разница есть, а ушедшее за край не названо пропавшим', async () => {
    const { site, open } = setup()
    const page = await open()

    site.rows = trains(2000)
    expect(await snapshot(page)).toContain('The snapshot is cut')
    site.rows = [['alert', 'Seats are held for 10 minutes', 5000], ...trains(2000)]

    const text = await snapshot(page, 1)

    expect(text).toMatch(/^Snapshot 2: only what changed/)
    expect(text).toContain('+ - alert "Seats are held for 10 minutes"')
    expect(text).toContain('The snapshot is cut')
    expect(text).not.toMatch(/^x /m)
  })
})
