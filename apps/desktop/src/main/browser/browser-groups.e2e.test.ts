import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import type {
  TabInfo,
  GroupInfo,
  HostChannel,
} from '@agentic-workstation/browser-protocol/protocol'

import { BrowserAgent } from './browser-agent'
import type { AgentCall } from './browser-agent'
import { BrowserChecks } from './browser-checks'
import { callOf } from './__fixtures__/fake-hub'
import { liveChrome } from './__fixtures__/live-chrome'
import type { LiveChrome } from './__fixtures__/live-chrome'

/**
 * Одна группа «AW» и вкладки, которые закрываются с концом хода (ADR 0273), - на живом Chromium с
 * собранным расширением:
 *
 *   pnpm --filter @agentic-workstation/browser-extension build
 *   AGENTIC_WORKSTATION_BROWSER_E2E=1 pnpm --filter @agentic-workstation/desktop exec vitest run src/main/browser/browser-groups.e2e.test.ts
 */

const live = await liveChrome()
/**
 * Прежняя сборка расширения (папка - в переменной): одна группа и закрытие с концом хода работают и
 * с ней, а то, что умеет только новая, пропускается. IDE сама кладёт новую и просит перезагрузиться.
 */
const legacy = Boolean(process.env['AGENTIC_WORKSTATION_BROWSER_E2E_EXTENSION'])

describe.skipIf(!live)('одна группа вкладок ИИ на живом Chrome', () => {
  // Без Chromium проверки пропущены, но их описание всё равно читается.
  const chrome = live as LiveChrome
  const ide = (channel: HostChannel) => {
    const agent = new BrowserAgent(chrome.hubs[channel])

    return { agent, checks: new BrowserChecks(agent, () => true) }
  }
  let installed: ReturnType<typeof ide>
  let dev: ReturnType<typeof ide>

  beforeAll(() => {
    installed = ide('installed')
    dev = ide('dev')
  })

  const chat = (id: string, projectPath = '/work/project'): AgentCall => ({
    ...callOf(`p-${id}`, id),
    projectPath,
  })
  const profileKey = () => chrome.hubs.installed.profiles()[0]?.key ?? ''
  const listing = () => chrome.hubs.installed.request(profileKey(), 'tabs.list', {})
  const groups = async (): Promise<GroupInfo[]> => (await listing()).groups
  const tab = async (tabId: number): Promise<TabInfo | undefined> =>
    (await listing()).tabs.find((item) => item.tabId === tabId)
  const titles = async () => (await groups()).map((group) => group.title)

  const open = async (call: AgentCall, path = '/page', { agent } = installed): Promise<number> =>
    (await agent.during(call, () => agent.open(call, `${chrome.base}${path}`))).tab.tabId
  const endTurn = async (call: AgentCall, { agent } = installed) => {
    agent.idle(call.conversationId ?? '')
    await agent.during(call, () => Promise.resolve())
  }
  const check = (
    taskId: string,
    expression = 'document.title',
    { checks } = installed,
    timeoutMs = 15_000,
  ) =>
    checks.read({
      taskId,
      projectPath: '/work/support',
      profile: '',
      origins: [chrome.base],
      url: `${chrome.base}/${taskId}`,
      expression,
      timeoutMs,
      signal: new AbortController().signal,
    })
  const checkTab = async (taskId: string) =>
    (await listing()).tabs.find((item) => item.url === `${chrome.base}/${taskId}`)
  const clean = async () => {
    for (const { agent } of [installed, dev])
      for (const session of agent.sessions.all()) await agent.finish(session.id)

    await expect.poll(titles).toEqual([])
  }

  afterAll(async () => {
    await installed.agent.dispose()
    await dev.agent.dispose()
    await chrome.close()
  })

  it('два разговора из разных проектов, две проверки и вторая IDE разом - одна группа, ничего не активно', async () => {
    const before = (await listing()).tabs.find((item) => item.active)?.tabId
    const [a, b, c] = await Promise.all([
      open(chat('a', '/work/gorilla-logic'), '/a'),
      open(chat('b', '/work/improving'), '/b'),
      legacy ? open(chat('c'), '/c') : open(chat('c'), '/c', dev),
      check('teams-1'),
      check('teams-2'),
    ])
    const { tabs } = await listing()
    const [group, ...more] = await groups()

    expect(more).toEqual([])
    expect(group).toMatchObject({ title: 'AW', color: 'orange' })
    expect(tabs.filter((item) => item.groupId === group?.groupId)).toHaveLength(5)
    expect(tabs.find((item) => item.active)?.tabId).toBe(before)

    // Агент ответил и не вызвал finish: его вкладки нет, остальные на месте.
    await endTurn(chat('a'))
    expect(await tab(a)).toBeUndefined()
    expect([await tab(b), await tab(c)].map((item) => item?.groupId)).toEqual([
      group?.groupId,
      group?.groupId,
    ])
    expect(await check('teams-1')).toBe('/teams-1')
    expect(await check('teams-2', 'window.shown')).toBe(false)
    await clean()
  }, 60_000)

  it('свёрнутая группа остаётся свёрнутой, а вкладка идёт в неё и из другого окна', async () => {
    const first = await open(chat('a'))
    const [group] = await groups()

    await chrome.inWorker(`await chrome.tabGroups.update(${group?.groupId}, { collapsed: true })`)
    const windowId = await chrome.inWorker<number>(
      `const made = await chrome.windows.create({ url: 'about:blank', focused: true }); return made.id`,
    )
    const second = await open(chat('b'))

    expect((await groups()).map((item) => [item.title, item.collapsed])).toEqual([['AW', !legacy]])
    expect((await tab(second))?.windowId).toBe((await tab(first))?.windowId)
    expect((await tab(second))?.windowId).not.toBe(windowId)
    await chrome.inWorker(`await chrome.windows.remove(${windowId})`)
    await clean()
  }, 60_000)

  it.skipIf(legacy)(
    'форма с вопросом «Покинуть сайт?» закрывается с концом хода и с отладчиком, и без него',
    async () => {
      for (const rested of [false, true]) {
        const call = chat('a')
        const form = await open(call, '/unsaved')

        await installed.agent.during(call, async () => {
          const page = await installed.agent.page(call)

          // Настоящий ввод: без него Chrome о несохранённом не спрашивает.
          await page.cdp('Runtime.evaluate', {
            expression: `document.querySelector('input').focus()`,
          })
          await page.cdp('Input.insertText', { text: 'Ada' })
          await page.cdp('Input.dispatchMouseEvent', {
            type: 'mousePressed',
            x: 60,
            y: 18,
            button: 'left',
            clickCount: 1,
          })
          await page.cdp('Input.dispatchMouseEvent', {
            type: 'mouseReleased',
            x: 60,
            y: 18,
            button: 'left',
            clickCount: 1,
          })
        })

        if (rested) {
          installed.agent.release({ id: 'p-other', conversationId: 'a' })
          await expect
            .poll(() => installed.agent.sessions.get('a')?.tabs.values().next().value?.attached)
            .toBe(false)
        }

        await endTurn(call)
        await expect.poll(() => tab(form), { timeout: 5_000 }).toBeUndefined()
      }

      await clean()
    },
    60_000,
  )

  it.skipIf(legacy)(
    'закрылась вкладка под взглядом человека - Teams не показан, человек там, где был',
    async () => {
      await check('teams-1')

      const human = await chrome.inWorker<number>(
        `return (await chrome.tabs.query({ active: true }))[0].id`,
      )
      const looks = async (tabId: number) => {
        await chrome.inWorker(
          `await chrome.tabs.update(${human}, { active: true }); await chrome.tabs.update(${tabId}, { active: true })`,
        )
        // Человек смотрит на вкладку хотя бы мгновение, прежде чем её закроют.
        await new Promise((resolve) => setTimeout(resolve, 150))
      }
      const isBack = async () => {
        await expect.poll(async () => (await tab(human))?.active).toBe(true)
        // Страница проверки сама помнит, показывали ли её хоть на миг.
        expect(await check('teams-1', 'window.shown')).toBe(false)
      }

      await looks(await open(chat('a')))
      await endTurn(chat('a'))
      await isBack()

      const agents = await open(chat('b'))

      await looks(agents)
      await chrome.inWorker(`await chrome.tabs.remove(${agents})`)
      await isBack()

      // Своя вкладка вплотную к группе, где осталась одна проверка: сосед справа - она.
      const own = await chrome.inWorker<number>(
        `const check = await chrome.tabs.query({ url: '${chrome.base}/teams-1' })
         return (await chrome.tabs.create({ url: 'about:blank', index: check[0].index, active: false })).id`,
      )

      expect((await tab(own))?.groupId).toBe(-1)
      await looks(own)
      await chrome.inWorker(`await chrome.tabs.remove(${own})`)
      await isBack()
      await clean()
    },
    60_000,
  )

  it('Chrome заморозил вкладку проверки - чтение, которое ждёт сеть, проходит, а вкладка остаётся скрытой', async () => {
    await check('teams-1')

    const before = await checkTab('teams-1')

    await chrome.freeze(`${chrome.base}/teams-1`)
    expect(await check('teams-1', "fetch('/x').then((answer) => answer.status)")).toBe(200)
    expect(await check('teams-1', 'window.shown')).toBe(false)
    expect((await checkTab('teams-1'))?.tabId).toBe(before?.tabId)
    await clean()
  }, 60_000)

  it('страница проверки зависла намертво - вкладка закрыта, следующая проверка открывает новую', async () => {
    const neighbour = await open(chat('a'))

    await check('teams-1')

    const before = await checkTab('teams-1')

    await expect(check('teams-1', '(() => { for (;;); })()', installed, 1_500)).rejects.toThrow(
      /did not answer/,
    )
    await expect.poll(() => checkTab('teams-1'), { timeout: 5_000 }).toBeUndefined()
    expect(await check('teams-1')).toBe('/teams-1')
    expect((await checkTab('teams-1'))?.tabId).not.toBe(before?.tabId)
    // Соседи по группе ни при чём.
    expect(await tab(neighbour)).toBeDefined()
    await clean()
  }, 60_000)

  it('человек перетащил в группу свою вкладку - агент закончил, она открыта и в группе', async () => {
    const agent = await open(chat('a'))
    const [group] = await groups()
    const human = await chrome.inWorker<number>(
      `const made = await chrome.tabs.create({ url: 'about:blank', active: false })
       await chrome.tabs.group({ groupId: ${group?.groupId}, tabIds: [made.id] })
       return made.id`,
    )

    await installed.agent.finishCall(chat('a'))
    expect(await tab(agent)).toBeUndefined()
    expect((await tab(human))?.groupId).toBe(group?.groupId)

    // Вкладка агента, вытащенная из группы, наоборот, теперь человека.
    const pulled = await open(chat('b'))

    await chrome.inWorker(`await chrome.tabs.ungroup([${pulled}])`)
    await endTurn(chat('b'))
    expect((await tab(pulled))?.groupId).toBe(-1)
    await chrome.inWorker(`await chrome.tabs.remove([${human}, ${pulled}])`)
    await clean()
  }, 60_000)

  it('человек закрыл группу целиком - все сессии узнали, следующая вкладка заводит её заново', async () => {
    await open(chat('a'))
    await open(chat('b'))
    const [group] = await groups()

    await chrome.inWorker(
      `const tabs = await chrome.tabs.query({ groupId: ${group?.groupId} }); await chrome.tabs.remove(tabs.map((item) => item.id))`,
    )

    for (const id of ['a', 'b']) {
      await expect.poll(() => installed.agent.sessions.get(id)?.tabs.size).toBe(0)
      expect(installed.agent.takeNotes(chat(id)).join(' ')).toMatch(
        /the user or the page closed it/,
      )
    }

    await Promise.all([open(chat('a')), open(chat('b'))])
    expect(await titles()).toEqual(['AW'])
    await clean()
  }, 60_000)

  it.skipIf(legacy)(
    'группу унесли в другое окно - она та же, вкладки идут в неё',
    async () => {
      const first = await open(chat('a'))
      const [group] = await groups()
      const windowId = await chrome.inWorker<number>(
        `const made = await chrome.windows.create({ url: 'about:blank', focused: false })
       await chrome.tabGroups.move(${group?.groupId}, { windowId: made.id, index: -1 })
       return made.id`,
      )
      const second = await open(chat('b'))

      expect(await titles()).toEqual(['AW'])
      expect([await tab(first), await tab(second)].map((item) => item?.windowId)).toEqual([
        windowId,
        windowId,
      ])
      await clean()
      await chrome.inWorker(`await chrome.windows.remove(${windowId}).catch(() => undefined)`)
    },
    60_000,
  )

  it.skipIf(legacy)(
    'IDE перезапустилась - остаётся только оставленное человеку, и у своего разговора',
    async () => {
      const lost = await open(chat('a'))
      const form = await open(chat('b'), '/form')

      installed.agent.leaveOpen(chat('b'))
      await check('teams-1')

      await chrome.restartIde('installed', () => {
        installed = ide('installed')
      })
      await expect.poll(() => installed.agent.sessions.get('b')?.tabs.size).toBe(1)
      await expect.poll(() => tab(lost), { timeout: 20_000 }).toBeUndefined()
      await expect.poll(() => checkTab('teams-1')).toBeUndefined()
      expect(await tab(form)).toBeDefined()
      expect(await titles()).toEqual(['AW'])
      installed.agent.endConversation('b')
      await expect.poll(titles).toEqual([])
    },
    60_000,
  )

  it.skipIf(legacy)(
    'расширение потеряло память посреди работы - вкладки и группа те же',
    async () => {
      const first = await open(chat('a'))

      await chrome.restartWorker()

      const second = await open(chat('b'))

      expect(await titles()).toEqual(['AW'])
      expect((await tab(second))?.groupId).toBe((await tab(first))?.groupId)
      await clean()
    },
    60_000,
  )

  it.skipIf(legacy)(
    'Chrome перезапустился и вернул окна - старой группы нет, новая одна',
    async () => {
      await open(chat('a'), '/a')
      await check('teams-1')
      await chrome.inWorker(
        `const [tab] = await chrome.tabs.query({ url: '${chrome.base}/a' })
       const mine = await chrome.tabs.create({ url: '${chrome.base}/mine', active: false })
       await chrome.tabs.group({ groupId: tab.groupId, tabIds: [mine.id] })
       await chrome.tabs.create({ url: '${chrome.base}/person', active: true })`,
      )
      await chrome.restart()

      const urls = async () =>
        (await listing()).tabs.map((item) => item.url.replace(chrome.base, ''))

      // Chrome возвращает вкладки и группы не сразу и не разом: ждём, чем всё кончится.
      await expect.poll(urls, { timeout: 15_000 }).toContain('/person')
      await expect
        .poll(async () => ({ urls: (await urls()).sort(), groups: await titles() }), {
          timeout: 15_000,
        })
        .toEqual({ urls: ['/mine', '/person', 'about:blank'], groups: [] })

      await open(chat('a'), '/again')
      await check('teams-1')
      expect(await titles()).toEqual(['AW'])
      await clean()
    },
    90_000,
  )
})
