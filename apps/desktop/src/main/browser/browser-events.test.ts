import { it, expect, describe, afterEach } from 'vitest'

import { BrowserAgent } from './browser-agent'
import { snapshot } from './page-snapshot'
import { callOf, FakeHub } from './__fixtures__/fake-hub'

const agents: BrowserAgent[] = []

const setup = () => {
  const hub = new FakeHub()

  hub.connect('work', 'Work')

  const agent = new BrowserAgent(hub)

  agents.push(agent)

  return { hub, agent }
}

afterEach(async () => {
  await Promise.all(agents.splice(0).map((agent) => agent.dispose()))
})

const dialog = (hub: FakeHub, tabId: number, type: string) =>
  hub.emit('work', {
    type: 'event',
    name: 'cdp-event',
    data: {
      tabId,
      method: 'Page.javascriptDialogOpening',
      params: { type, message: 'Leave site?' },
    },
  })

const answers = (hub: FakeHub) =>
  hub
    .calls('cdp')
    .filter((call) => call.params['method'] === 'Page.handleJavaScriptDialog')
    .map((call) => call.params['params'])

describe('события расширения', () => {
  it('«Покинуть сайт?» на вкладке человека - остаться и сказать модели; на своей - уйти', async () => {
    const { hub, agent } = setup()
    const call = callOf('p1')
    const human = hub.addTab('work')
    const taken = await agent.page(call, {
      profileKey: 'work',
      tabId: human.tabId,
      launch: 'run1',
      title: null,
    })
    const own = await agent.open(call, '')

    dialog(hub, taken.tab.tabId, 'beforeunload')
    await expect.poll(() => answers(hub)).toEqual([{ accept: false }])
    expect(agent.takeNotes(call).join(' ')).toMatch(/unsaved changes.*Ask the user/)
    expect(agent.takeNotes(call)).toEqual([])

    dialog(hub, own.tab.tabId, 'beforeunload')
    dialog(hub, taken.tab.tabId, 'confirm')
    await expect
      .poll(() => answers(hub))
      .toEqual([{ accept: false }, { accept: true }, { accept: true }])
    expect(taken.tab.console.at(-2)?.text).toMatch(/dismissed/)
  })

  it('«Отмена» на плашке Chrome - как Stop: вкладки закрыты, модели - объяснение один раз', async () => {
    const { hub, agent } = setup()
    const call = callOf('p1', 'tab-1')
    const page = await agent.open(call, '')

    hub.emit('work', {
      type: 'event',
      name: 'debugger-detached',
      data: { tabId: page.tab.tabId, reason: 'canceled_by_user' },
    })

    await expect.poll(() => hub.tab('work', page.tab.tabId)).toBeUndefined()
    expect(() => agent.session(call)).toThrow(/Cancel on the "started debugging/)
    expect(agent.session(call).tabs.size).toBe(0)
  })

  it('страница сменила адрес или документ - ссылки снимка сброшены', async () => {
    const { hub, agent } = setup()
    const page = await agent.open(callOf('p1'), 'https://example.com/a')

    expect(page.tab.refs.refOf('', 5)).toBe('e1')
    hub.emit('work', {
      type: 'event',
      name: 'tab-updated',
      data: { tab: { ...hub.tab('work', page.tab.tabId)!, url: 'https://example.com/a' } },
    })
    expect(page.tab.refs.size).toBe(1)

    hub.emit('work', {
      type: 'event',
      name: 'tab-updated',
      data: { tab: { ...hub.tab('work', page.tab.tabId)!, url: 'https://example.com/b' } },
    })
    // Тот же ли документ, ещё неизвестно: до сверки ссылка не действует.
    expect(() => page.elementOf('e1')).toThrow(/Take a new snapshot/)

    // Chrome документ не назвал - ссылки сброшены, а номер e1 больше никому не достанется.
    await agent.page(callOf('p1'))
    expect(page.tab.refs.size).toBe(0)
    expect(page.tab.refs.refOf('', 5)).toBe('e2')
    hub.emit('work', {
      type: 'event',
      name: 'cdp-event',
      data: {
        tabId: page.tab.tabId,
        method: 'Page.frameNavigated',
        params: { frame: { id: 'child', parentId: 'main' } },
      },
    })
    expect(page.tab.refs.size).toBe(1)
    hub.emit('work', {
      type: 'event',
      name: 'cdp-event',
      data: {
        tabId: page.tab.tabId,
        method: 'Page.frameNavigated',
        params: { frame: { id: 'main' } },
      },
    })
    expect(page.tab.refs.size).toBe(0)
  })

  it('сайт сам сменил адрес (pushState) - документ тот же, ссылки живы; новая страница - нет', async () => {
    const { hub, agent } = setup()
    let loaderId = 'doc-1'

    hub.cdp.set('Page.getFrameTree', () => ({ frameTree: { frame: { id: 'main', loaderId } } }))
    hub.cdp.set('Accessibility.getFullAXTree', () => ({
      nodes: [
        { nodeId: '1', role: { value: 'RootWebArea' }, childIds: ['2'] },
        {
          nodeId: '2',
          parentId: '1',
          role: { value: 'button' },
          name: { value: 'Buy' },
          backendDOMNodeId: 5,
        },
      ],
    }))

    const page = await agent.open(callOf('p1'), 'https://example.com/a')
    const goTo = (path: string) =>
      hub.emit('work', {
        type: 'event',
        name: 'tab-updated',
        data: { tab: { ...hub.tab('work', page.tab.tabId)!, url: `https://example.com/${path}` } },
      })

    expect(await snapshot(page)).toContain('button "Buy" [ref=e1]')
    goTo('b')
    expect((await agent.page(callOf('p1'))).elementOf('e1').node).toBe(5)

    // Страница открылась, пока отладчик был снят: событие перехода не дошло, документ другой.
    loaderId = 'doc-2'
    goTo('c')

    const next = await agent.page(callOf('p1'))

    expect(() => next.elementOf('e1')).toThrow(/Take a new snapshot/)
    expect(await snapshot(next)).toContain('button "Buy" [ref=e2]')
  })
})
