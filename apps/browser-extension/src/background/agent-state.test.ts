import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { HostChannel, SessionSummary } from '@agentic-workstation/browser-protocol/protocol'

import { AgentTabs, ORPHAN_MS } from './agent-state'
import { LEFT_TAB_MS } from './agent-state.utils'
import { HiddenTabsGuard } from './quiet-tabs'
import { FakeChrome } from './__fixtures__/fake-chrome'

const SITE = 'https://site.example/'
const TEAMS = 'https://teams.microsoft.com/v2/'
const OWNER = { id: 'chat-1', title: 'web' }
const HANDS = { release: () => Promise.resolve(), readyToClose: () => Promise.resolve() }

let browser: FakeChrome

/** Сервис-воркер расширения; новый на том же Chrome - перезагрузка расширения. */
const extension = async (...channels: HostChannel[]) => {
  const agents = new AgentTabs(HANDS)

  for (const channel of channels) await connect(agents, channel, [])

  return agents
}

/** IDE на связи и прислала первую сводку: вкладки, которые она держит. */
const connect = (agents: AgentTabs, channel: HostChannel, held: number[]) => {
  const sessions: SessionSummary[] = [{ id: 'chat', title: 'web', tabIds: held }]

  agents.welcome(channel)

  return agents.sessions(channel, held.length ? sessions : [])
}

const open = async (agents: AgentTabs, url = SITE, channel: HostChannel = 'installed') =>
  (await agents.open(channel, { url, hidden: url === TEAMS })).tab.tabId

const groupOf = (tabId: number) => browser.tab(tabId)?.groupId
const titles = () => browser.groups.map((group) => group.title)

beforeEach(() => {
  browser = new FakeChrome()
  vi.stubGlobal('chrome', browser.api)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('одна группа «AW» в профиле Chrome (ADR 0273)', () => {
  it('вкладки двух разговоров и двух проверок, открытые разом, - в одной группе', async () => {
    const agents = await extension('installed')
    const tabs = await Promise.all([
      open(agents),
      open(agents, 'https://other.example/'),
      open(agents, TEAMS),
      open(agents, TEAMS),
    ])

    expect(titles()).toEqual(['AW'])
    expect(new Set(tabs.map(groupOf)).size).toBe(1)
    expect(tabs.some((id) => browser.tab(id)?.active)).toBe(false)
  })

  it('человек перешёл в другое окно - новая вкладка всё равно в той же группе и её окне', async () => {
    const agents = await extension('installed')
    const first = await open(agents)

    browser.focusedWindow = 2

    const second = await open(agents)

    expect(groupOf(second)).toBe(groupOf(first))
    expect(browser.tab(second)?.windowId).toBe(1)
  })

  it('свёрнутая человеком остаётся свёрнутой, развёрнутая - развёрнутой', async () => {
    const agents = await extension('installed')

    await open(agents)
    browser.groups[0]!.collapsed = true
    await open(agents)
    expect(browser.groups[0]?.collapsed).toBe(true)

    browser.groups[0]!.collapsed = false
    await open(agents)
    expect(browser.groups[0]?.collapsed).toBe(false)
  })

  it('последняя вкладка закрылась - группы нет; следующая заводит её заново', async () => {
    const agents = await extension('installed')
    const [first, second] = [await open(agents), await open(agents)]

    await agents.close([first])
    expect(titles()).toEqual(['AW'])
    await agents.close([second])
    expect(titles()).toEqual([])

    await open(agents)
    expect(titles()).toEqual(['AW'])
  })

  it('человек закрыл группу целиком - следующая вкладка заводит новую, одну', async () => {
    const agents = await extension('installed')

    for (const id of [await open(agents), await open(agents)]) browser.remove(id)

    await Promise.all([open(agents), open(agents)])
    expect(titles()).toEqual(['AW'])
  })

  it('человек переименовал группу - вкладки идут в неё же', async () => {
    const agents = await extension('installed')
    const first = await open(agents)

    browser.groups[0]!.title = 'Robots'
    expect(groupOf(await open(agents))).toBe(groupOf(first))
    expect(titles()).toEqual(['Robots'])
  })

  it('установленная IDE и dev делят одну группу; ушла одна - вкладки другой на месте', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })

    const agents = await extension('installed', 'dev')
    const mine = await open(agents)
    const dev = await open(agents, SITE, 'dev')

    expect(groupOf(dev)).toBe(groupOf(mine))

    agents.gone('dev')
    await vi.advanceTimersByTimeAsync(ORPHAN_MS + 100)

    await vi.waitFor(() => expect(browser.tab(dev)).toBeUndefined())
    expect(browser.tab(mine)).toBeDefined()
    expect(titles()).toEqual(['AW'])
  })
})

describe('вкладка человека в группе', () => {
  it('агенты закончили - её никто не закрывает и не выводит из группы', async () => {
    const agents = await extension('installed')
    const agent = await open(agents)
    const human = browser.human(1, 'https://mail.example/', groupOf(agent))

    await agents.close([agent])

    expect(browser.tab(human.id)?.groupId).toBe(browser.groups[0]?.id)
    // Новая вкладка агента встаёт рядом с ней, а не в новую группу.
    expect(groupOf(await open(agents))).toBe(human.groupId)
  })
})

describe('перезапуски: двух групп не остаётся', () => {
  it('IDE перезапустилась без сессий - её вкладки закрыты, чужие и оставленные человеку целы', async () => {
    const agents = await extension('installed', 'dev')
    const lost = await open(agents)
    const left = await open(agents)
    const dev = await open(agents, SITE, 'dev')

    await agents.leave('installed', left, OWNER)
    agents.gone('installed')
    await connect(agents, 'installed', [])

    expect(browser.tab(lost)).toBeUndefined()
    expect([left, dev].map(groupOf)).toEqual([browser.groups[0]?.id, browser.groups[0]?.id])
    // По этой отметке IDE узнаёт свою вкладку; другой IDE она не видна.
    expect((await agents.marks('installed')).ownerOf(left)).toEqual(OWNER)
    expect((await agents.marks('dev')).ownerOf(left)).toBeUndefined()
  })

  it('расширение перезагрузилось - вкладки идут в ту же группу', async () => {
    const first = await open(await extension('installed'))
    const agents = new AgentTabs(HANDS)

    await connect(agents, 'installed', [first])

    expect(groupOf(await open(agents))).toBe(groupOf(first))
    expect(titles()).toEqual(['AW'])
  })

  it('хранилище расширения потеряно - группа находится по имени', async () => {
    const first = await open(await extension('installed'))

    delete browser.storage['agentState']

    expect(groupOf(await open(new AgentTabs(HANDS)))).toBe(groupOf(first))
  })

  it('Chrome перезапустился - вкладки агента закрыты, человека и оставленные ему вышли из группы', async () => {
    const agents = await extension('installed')
    const agent = await open(agents)

    await agents.leave('installed', await open(agents, 'https://form.example/'), OWNER)
    browser.human(1, 'https://mail.example/', groupOf(agent))
    browser.restart()

    const restarted = new AgentTabs(HANDS)

    await restarted.browserStarted()

    expect(titles()).toEqual([])
    expect(browser.tabs.map((tab) => tab.url)).not.toContain(SITE)
    expect(browser.tabs.map((tab) => tab.url)).toEqual(
      expect.arrayContaining(['https://form.example/', 'https://mail.example/']),
    )

    await open(restarted)
    expect(titles()).toEqual(['AW'])
  })

  it('IDE на связи раньше, чем Chrome сказал о старте, - вкладка агента всё равно закрыта', async () => {
    const agents = await extension('installed')
    const agent = await open(agents)

    browser.human(1, 'https://mail.example/', groupOf(agent))
    browser.restart()

    const restarted = new AgentTabs(HANDS)

    await connect(restarted, 'installed', [])

    const fresh = await open(restarted, 'https://new.example/')

    await restarted.browserStarted()

    expect(browser.tabs.map((tab) => tab.url)).not.toContain(SITE)
    expect(browser.tabs.map((tab) => tab.url)).toContain('https://mail.example/')
    expect(groupOf(fresh)).toBe(browser.groups[0]?.id)
    expect(titles()).toEqual(['AW'])
  })

  it('Chrome вернул группу позже, чем агент открыл новую вкладку, - остаётся одна', async () => {
    const agents = await extension('installed')

    await open(agents)
    browser.restart()

    // Chrome ещё не вернул группу: старта она не застала.
    const late = { tabs: browser.tabs, groups: browser.groups }

    browser.tabs = late.tabs.filter((tab) => tab.groupId === -1)
    browser.groups = []

    const restarted = new AgentTabs(HANDS)

    await restarted.browserStarted()

    const fresh = await open(restarted)

    browser.tabs.push(...late.tabs.filter((tab) => tab.groupId !== -1))
    browser.groups.push(...late.groups)
    await restarted.group.seen(late.groups[0] as unknown as chrome.tabGroups.TabGroup)

    expect(browser.groups.map((group) => group.id)).toEqual([groupOf(fresh)])
    expect(browser.tab(fresh)).toBeDefined()
  })
})

describe('прежние сборки', () => {
  /** Группа, которую завела прежняя сборка: своя у разговора, вкладка записана без общей группы. */
  const legacyGroup = (title: string, url: string, generation = 0) => {
    const id = 500 + browser.groups.length
    const tab = browser.human(1, url)

    tab.groupId = id
    browser.groups.push({ id, windowId: 1, title, color: 'orange', collapsed: false })

    const state = (browser.storage['agentState'] ?? {
      installed: { tabs: {}, groups: {} },
      dev: { tabs: {}, groups: {} },
    }) as Record<HostChannel, { tabs: Record<string, unknown>; groups: Record<string, string> }>

    state.dev.tabs[tab.id] = { groupId: id, url, generation }
    state.dev.groups[id] = title
    browser.storage['agentState'] = state

    return tab.id
  }

  it('новая IDE пришла без сессий - группы «AW · проект» и «AW · Checks 2» убраны', async () => {
    legacyGroup('AW · gorilla-logic', 'https://a.example/')
    legacyGroup('AW · Checks 2', TEAMS)

    const agents = new AgentTabs(HANDS)

    await connect(agents, 'dev', [])
    expect(titles()).toEqual([])
  })

  it('в прежней группе осталась только вкладка человека - группа распущена, вкладка открыта', async () => {
    const agent = legacyGroup('AW · web', 'https://a.example/')
    const human = browser.human(1, 'https://mail.example/', groupOf(agent))

    await connect(new AgentTabs(HANDS), 'dev', [])

    expect(titles()).toEqual([])
    expect(browser.tab(human.id)?.groupId).toBe(-1)
  })

  it('прежнюю группу держит живая IDE - она становится общей, id тот же, вкладка на месте', async () => {
    const held = legacyGroup('AW · web', 'https://a.example/')
    const groupId = groupOf(held)
    const agents = new AgentTabs(HANDS)

    await connect(agents, 'dev', [held])

    expect(groupOf(await open(agents, SITE, 'installed'))).toBe(groupId)
    expect(titles()).toEqual(['AW'])
    expect(groupOf(held)).toBe(groupId)
  })
})

describe('вкладки проверок заданий не становятся активными', () => {
  const guarded = async () => {
    const agents = await extension('installed')
    const guard = new HiddenTabsGuard(() => agents.hidden())
    const moves: Promise<void>[] = []

    browser.onActivated = (info) => moves.push(guard.activated(info))

    return {
      agents,
      settled: async () => {
        for (let count = -1; count !== moves.length;) {
          count = moves.length
          await Promise.all(moves)
        }
      },
    }
  }

  it('закрылась вкладка агента, на которую смотрел человек, - он там, где был, а не в Teams', async () => {
    const { agents, settled } = await guarded()
    const human = browser.activeIn(1)?.id ?? -1
    const agent = await open(agents)
    const check = await open(agents, TEAMS)
    const seen: number[] = []

    browser.activate(human)
    browser.activate(agent)
    browser.onActivated = ({ tabId }) => seen.push(tabId)

    await agents.close([agent])
    await settled()

    expect(browser.activeIn(1)?.id).toBe(human)
    expect(seen).not.toContain(check)
  })

  it.each(['вкладку агента', 'свою вкладку'])(
    'человек сам закрыл %s рядом с Teams - Chrome показывает ту, где он был, а не Teams',
    async (which) => {
      const { agents, settled } = await guarded()
      const human = browser.activeIn(1)?.id ?? -1
      const near = which === 'свою вкладку' ? browser.human(1, SITE).id : await open(agents)
      const check = await open(agents, TEAMS)

      browser.activate(human)
      browser.activate(near)
      await settled()

      const seen: number[] = []

      browser.onActivated = ({ tabId }) => seen.push(tabId)
      browser.remove(near)

      expect(seen).toEqual([human])
      expect(browser.tab(check)?.active).toBe(false)
    },
  )

  it('Chrome всё же показал Teams - сторож сразу уводит с неё', async () => {
    const { agents, settled } = await guarded()
    const human = browser.activeIn(1)?.id ?? -1
    const agent = await open(agents)
    const check = await open(agents, TEAMS)

    browser.activate(agent)
    await settled()
    // Соседа назначить не успели.
    delete browser.tab(agent)?.openerTabId
    browser.remove(agent)
    expect(browser.activeIn(1)?.id).toBe(check)
    await settled()

    expect(browser.activeIn(1)?.id).toBe(human)
  })

  it('человек сам открыл вкладку проверки - его выбор не трогают', async () => {
    const { agents, settled } = await guarded()
    const check = await open(agents, TEAMS)

    browser.activate(check)
    await settled()

    expect(browser.activeIn(1)?.id).toBe(check)
  })

  it('в окне остались одни проверки - открывается пустая вкладка', async () => {
    const { agents, settled } = await guarded()
    const human = browser.activeIn(1)?.id ?? -1
    const check = await open(agents, TEAMS)

    await settled()
    browser.remove(human)
    await settled()

    expect(browser.activeIn(1)?.url).toBe('chrome://newtab/')
    expect(browser.tab(check)?.active).toBe(false)
  })

  it('окон нет вовсе - окно с пустой вкладкой, проверка в фоне', async () => {
    const agents = await extension('installed')

    browser.tabs = []

    const check = await open(agents, TEAMS)

    expect(browser.tab(check)?.active).toBe(false)
    expect(browser.tab(check)?.autoDiscardable).toBe(false)
  })
})

describe('вкладка, оставленная человеку', () => {
  it('сутки без внимания - закрывается; открытая сейчас и просмотренная недавно ждут', async () => {
    const agents = await extension('installed')
    const [old, recent, watched] = [await open(agents), await open(agents), await open(agents)]
    const now = Date.now()

    for (const id of [old, recent, watched]) await agents.leave('installed', id, OWNER)

    expect(browser.tab(old)?.autoDiscardable).toBe(false)
    browser.activate(watched)
    vi.useFakeTimers({ toFake: ['Date'], now: now + LEFT_TAB_MS + 60_000 })
    browser.tab(recent)!.lastAccessed = Date.now() - 60_000
    await agents.expireLeft()

    expect([old, recent, watched].map((id) => Boolean(browser.tab(id)))).toEqual([
      false,
      true,
      true,
    ])
  })

  it('агент снова взял её в работу - срок и отметка сняты', async () => {
    const agents = await extension('installed')
    const tab = await open(agents)

    await agents.leave('installed', tab, OWNER)
    await agents.leave('installed', tab, null)

    expect((await agents.marks('installed')).ownerOf(tab)).toBeUndefined()
    await connect(agents, 'installed', [])
    expect(browser.tab(tab)).toBeUndefined()
  })
})
