import { it, expect, describe, afterEach } from 'vitest'

import { BrowserAgent } from './browser-agent'
import type { AgentCall } from './browser-agent'
import { BrowserChecks } from './browser-checks'
import { LiveTalk } from './live-talk'
import { callOf, FakeHub } from './__fixtures__/fake-hub'

/**
 * Одна группа «AW» на все разговоры, проверки и IDE профиля Chrome, и вкладки, которые закрываются
 * с концом хода (ADR 0273), - сторона IDE. Сторона расширения - agent-state.test.ts, вместе на
 * живом Chrome - browser-groups.e2e.test.ts.
 */

const agents: BrowserAgent[] = []

const ideOn = (hub: FakeHub, options: ConstructorParameters<typeof BrowserAgent>[1] = {}) => {
  const agent = new BrowserAgent(hub, { graceMs: 40, ...options })

  agents.push(agent)
  hub.cdp.set('Runtime.evaluate', () => ({ result: { value: 'Teams' } }))

  return { agent, checks: new BrowserChecks(agent, () => true) }
}

const setup = (
  options: ConstructorParameters<typeof BrowserAgent>[1] & { legacy?: boolean } = {},
) => {
  const hub = new FakeHub()

  hub.legacy = options.legacy ?? false
  hub.connect('work', 'Work')

  return { hub, ...ideOn(hub, options) }
}

const chat = (id: string, projectPath = '/work/project'): AgentCall => ({
  ...callOf(`p-${id}`, id),
  projectPath,
})

const readCheck = (checks: BrowserChecks, taskId: string) =>
  checks.read({
    taskId,
    projectPath: '/work/support',
    profile: '',
    origins: ['https://teams.microsoft.com'],
    url: 'https://teams.microsoft.com/v2/',
    expression: 'document.title',
    timeoutMs: 5000,
    signal: new AbortController().signal,
  })

const open = async (agent: BrowserAgent, call: AgentCall, url = '') =>
  (await agent.during(call, () => agent.open(call, url))).tab.tabId

/** Ход разговора кончился, и всё, что с ним уходит, ушло. */
const endTurn = async (agent: BrowserAgent, call: AgentCall) => {
  agent.idle(call.conversationId ?? '')
  await agent.during(call, () => Promise.resolve())
}

const titles = (hub: FakeHub) => hub.groupsIn('work').map((group) => group.title)

afterEach(async () => {
  await Promise.all(agents.splice(0).map((agent) => agent.dispose()))
})

describe.each([
  ['нынешнее расширение', false],
  ['прежняя сборка расширения', true],
])('одна группа на профиль: %s', (_name, legacy) => {
  it('два разговора из разных проектов и две проверки разом - одна группа «AW»', async () => {
    const { hub, agent, checks } = setup({ legacy })

    await Promise.all([
      open(agent, chat('a', '/work/gorilla-logic')),
      open(agent, chat('b', '/work/improving')),
      readCheck(checks, 't1'),
      readCheck(checks, 't2'),
    ])

    expect(titles(hub)).toEqual(['AW'])
    expect(hub.calls('tabs.open')).toHaveLength(4)
  })

  it('IDE перезапустилась, а группа жива - вкладка идёт в неё', async () => {
    const { hub, agent } = setup({ legacy })

    await open(agent, chat('a'))

    // Второй IDE (dev рядом с установленной) id группы никто не говорил.
    await open(ideOn(hub).agent, chat('b'))

    expect(titles(hub)).toEqual(['AW'])
  })

  it('человек закрыл группу - узнают все сессии, а следующие вкладки заводят её заново, одну', async () => {
    const { hub, agent } = setup({ legacy })
    const [a, b] = [chat('a'), chat('b')]
    const tabs = [await open(agent, a), await open(agent, b)]

    hub.closeGroup('work', hub.groupsIn('work')[0]?.groupId ?? -1)

    for (const [index, call] of [a, b].entries()) {
      expect(agent.sessions.get(call.conversationId ?? '')?.tabs.size).toBe(0)
      expect(agent.takeNotes(call).join(' ')).toMatch(
        new RegExp(`Tab ${tabs[index]} .*user or the page closed it`),
      )
    }

    await Promise.all([open(agent, a), open(agent, b)])
    expect(titles(hub)).toEqual(['AW'])
  })

  it('finish и конец хода закрывают только свои вкладки, группа с чужими остаётся', async () => {
    const { hub, agent, checks } = setup({ legacy })
    const [a, b, c] = [chat('a'), chat('b'), chat('c')]
    const [mine, turn, other] = [await open(agent, a), await open(agent, b), await open(agent, c)]

    await readCheck(checks, 't1')
    const { groupId = -1 } = hub.groupsIn('work')[0] ?? {}
    const human = hub.addTab('work', { groupId })

    expect(await agent.finishCall(a)).toEqual({ closed: 1, released: 0 })
    await endTurn(agent, b)

    expect([mine, turn].map((id) => hub.tab('work', id))).toEqual([undefined, undefined])
    expect(hub.tab('work', other)?.groupId).toBe(groupId)
    expect(hub.tab('work', human.tabId)?.groupId).toBe(groupId)
    // Проверка читает ту же вкладку: её никто не закрыл.
    await readCheck(checks, 't1')
    expect(hub.calls('tabs.open')).toHaveLength(4)
    expect(hub.calls('tabs.ungroup')).toEqual([])
  })

  it('вкладку соседа не взять, не нажать и не закрыть', async () => {
    const { agent } = setup({ legacy })
    const [a, b] = [chat('a'), chat('b')]
    const wanted = { profileKey: 'work', tabId: await open(agent, a), launch: 'run1', title: null }

    await open(agent, b)

    await expect(agent.page(b, wanted)).rejects.toThrow(/Another conversation is working/)
    await expect(agent.closeTab(b, wanted)).rejects.toThrow(/You don't hold tab/)
    expect(() => agent.leaveOpen(b, wanted)).toThrow(/You don't hold tab/)
  })
})

describe('конец хода закрывает вкладки агента', () => {
  it('агент ответил без finish - его вкладки нет; вернулся к ней - узнаёт адрес', async () => {
    const { hub, agent } = setup()
    const a = chat('a')
    const tab = await open(agent, a, 'https://site.example/report')

    await endTurn(agent, a)

    expect(hub.tab('work', tab)).toBeUndefined()
    expect(titles(hub)).toEqual([])
    await expect(agent.page(a)).rejects.toThrow(
      /closed when your last turn ended: https:\/\/site\.example\/report/,
    )
    // Следующая вкладка - в том же профиле, и прошлое больше не вспоминается.
    await open(agent, a)
    expect(agent.sessions.get('a')?.closed).toEqual([])
  })

  it('взятую у человека вкладку конец хода не закрывает', async () => {
    const { hub, agent } = setup()
    const a = chat('a')
    const human = hub.addTab('work')

    await agent.page(a, { profileKey: 'work', tabId: human.tabId, launch: 'run1', title: null })
    await endTurn(agent, a)

    expect(hub.tab('work', human.tabId)).toBeDefined()
    expect(hub.framed.size).toBe(0)
  })

  it('звонок: между репликами вкладка на месте, с концом звонка закрывается', async () => {
    const talk = new LiveTalk()
    const { hub, agent } = setup({ talk })
    const a = chat('a')
    const tab = await open(agent, a)

    talk.changed('a')
    await endTurn(agent, a)
    expect(hub.tab('work', tab)).toBeDefined()

    // Второй ход звонка тоже кончился, и человек положил трубку.
    agent.idle('a')
    talk.changed(null)
    await expect.poll(() => hub.tab('work', tab)).toBeUndefined()
  })

  it('звонок кончился посреди хода - вкладка живёт до конца хода', async () => {
    const talk = new LiveTalk()
    const { hub, agent } = setup({ talk })
    const a = chat('a')

    talk.changed('a')

    const tab = await open(agent, a)

    talk.changed(null)
    await agent.during(a, () => Promise.resolve())
    expect(hub.tab('work', tab)).toBeDefined()
    await endTurn(agent, a)
    expect(hub.tab('work', tab)).toBeUndefined()
  })
})

describe('вкладка, оставленная человеку', () => {
  const leave = async (options: Parameters<typeof setup>[0] = {}) => {
    const { hub, agent } = setup(options)
    const a = chat('a')
    const form = await open(agent, a, 'https://form.example/')

    await open(agent, a)
    agent.leaveOpen(a, { profileKey: 'work', tabId: form, launch: null, title: null })

    return { hub, agent, a, form }
  }

  it.each([false, true])(
    'переживает конец хода, проверку в том же ходу и finish (прежнее расширение: %s)',
    async (legacy) => {
      const { hub, agent, a, form } = await leave({ legacy })

      // Агент проверил форму снимком уже после того, как оставил её.
      await agent.page(a, { profileKey: 'work', tabId: form, launch: null, title: null })
      await agent.finishCall(a)
      await endTurn(agent, a)

      expect(hub.tab('work', form)).toBeDefined()
      expect(hub.framed.size).toBe(0)
      expect(agent.sessions.get('a')?.tabs.size).toBe(1)
    },
  )

  it('агент вернулся к ней - предупреждён, и с концом этого хода она закрывается', async () => {
    const { hub, agent, a, form } = await leave()

    await endTurn(agent, a)
    // Код из чата: следующий ход входит в той же вкладке без ссылки на неё.
    expect((await agent.page(a)).tab.tabId).toBe(form)
    expect(agent.takeNotes(a).join(' ')).toMatch(/closes when this turn ends/)
    await endTurn(agent, a)

    expect(hub.tab('work', form)).toBeUndefined()
  })

  it('процесс разговора уснул - ждёт; разговор закрыли - закрывается', async () => {
    const { hub, agent, a, form } = await leave()

    await endTurn(agent, a)
    agent.release({ id: 'p-a', conversationId: 'a' })
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(hub.tab('work', form)).toBeDefined()

    agent.endConversation('a')
    await expect.poll(() => hub.tab('work', form)).toBeUndefined()
  })

  it('человек нажал Stop в окне расширения - закрывается со всеми', async () => {
    const { hub, form } = await leave()

    hub.emit('work', { type: 'event', name: 'session-stop', data: { sessionId: 'a' } })
    await expect.poll(() => hub.tab('work', form)).toBeUndefined()
  })

  it('IDE перезапустилась - вкладка снова у своего разговора, и закрывается вместе с ним', async () => {
    const { hub, agent, a, form } = await leave()

    await endTurn(agent, a)
    await agent.dispose()
    expect(hub.tab('work', form)).toBeDefined()

    const next = ideOn(hub).agent

    hub.connect('work', 'Work')
    await expect.poll(() => next.sessions.get('a')?.tabs.size).toBe(1)
    await expect(
      next.page(chat('b'), { profileKey: 'work', tabId: form, launch: 'run1', title: null }),
    ).rejects.toThrow(/Another conversation is working/)

    next.endConversation('a')
    await expect.poll(() => hub.tab('work', form)).toBeUndefined()
  })

  it('взятая у человека и так остаётся', async () => {
    const { hub, agent } = setup()
    const a = chat('a')
    const human = hub.addTab('work')

    await agent.page(a, { profileKey: 'work', tabId: human.tabId, launch: 'run1', title: null })
    expect(agent.leaveOpen(a)).toMatchObject({ left: false })
    expect(hub.calls('tabs.leave')).toEqual([])
  })
})
