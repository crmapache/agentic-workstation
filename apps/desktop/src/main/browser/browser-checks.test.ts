import { it, expect, describe, afterEach } from 'vitest'

import { BrowserAgent } from './browser-agent'
import { BrowserChecks, guardedExpression } from './browser-checks'
import type { CheckRead } from './browser-checks'
import { BrowserError } from './browser-error'
import { FakeHub } from './__fixtures__/fake-hub'

/**
 * Чтение вкладок проверками заданий (ADR 0241) на подделке Chrome: своя фоновая вкладка на адрес,
 * без фокуса, рамки и курсора, отладчик только на время чтения.
 */

const agents: BrowserAgent[] = []

afterEach(async () => {
  await Promise.all(agents.splice(0).map((agent) => agent.dispose()))
})

const setup = (usable = true) => {
  const hub = new FakeHub()

  hub.connect('work', 'Work')

  const agent = new BrowserAgent(hub)

  agents.push(agent)
  hub.cdp.set('Runtime.evaluate', () => ({ result: { value: 'Teams | Chat' } }))

  return { hub, checks: new BrowserChecks(agent, () => usable) }
}

const read = (patch: Partial<CheckRead> = {}): CheckRead => ({
  taskId: 't1',
  projectPath: '/work/support',
  profile: '',
  origins: ['https://teams.microsoft.com'],
  url: 'https://teams.microsoft.com/v2/',
  expression: 'document.title',
  timeoutMs: 5000,
  signal: new AbortController().signal,
  ...patch,
})

const methods = (hub: FakeHub) =>
  hub.requests.map((request) =>
    request.method === 'cdp' ? `cdp ${String(request.params['method'])}` : request.method,
  )

describe('BrowserChecks', () => {
  it('открывает свою вкладку в фоне, не выгружаемую, и читает без фокуса, рамки и курсора', async () => {
    const { hub, checks } = setup()

    expect(await checks.read(read())).toBe('Teams | Chat')

    const opened = hub.requests.find((request) => request.method === 'tabs.open')

    expect(opened?.params).toMatchObject({ groupTitle: 'AW', keep: true })
    expect(methods(hub)).toContain('cdp Runtime.evaluate')
    expect(methods(hub)).not.toContain('cdp Emulation.setFocusEmulationEnabled')
    expect(methods(hub)).not.toContain('overlay.frame')
    expect(methods(hub)).not.toContain('overlay.cursor')
    expect(hub.attached.size).toBe(0)
  })

  it('вторая проверка читает ту же вкладку, а не открывает новую', async () => {
    const { hub, checks } = setup()

    await checks.read(read())
    await checks.read(read({ url: 'https://teams.microsoft.com/v2/other' }))

    expect(methods(hub).filter((method) => method === 'tabs.open')).toHaveLength(1)
  })

  it('вкладка ушла на другой адрес - её закрывают и открывают заново; человек смотрит - не трогают', async () => {
    const { hub, checks } = setup()

    await checks.read(read())

    const first = hub.requests.find((request) => request.method === 'tabs.open')
    const tabId = (
      hub.requests.filter((request) => request.method === 'debugger.attach')[0]?.params as {
        tabId: number
      }
    ).tabId
    const tab = hub.tab('work', tabId)

    expect(first).toBeDefined()

    if (tab) {
      tab.url = 'https://login.microsoftonline.com/'
      tab.active = true
    }

    await expect(checks.read(read())).rejects.toThrow(/in front of the person/)

    if (tab) tab.active = false

    await checks.read(read())

    expect(methods(hub).filter((method) => method === 'tabs.open')).toHaveLength(2)
    expect(hub.tab('work', tabId)).toBeUndefined()
  })

  /** Страница отвечает на выражения по списку: null - молчит, пока её не бросят ждать. */
  const answering = (hub: FakeHub, answers: ((expression: string) => unknown)[]) => {
    const asked: string[] = []

    hub.cdp.set('Runtime.evaluate', (params) => {
      asked.push(String(params['expression']))

      const answer = (answers.shift() ?? (() => 'Teams'))(asked.at(-1) ?? '')

      if (answer === null)
        throw new BrowserError('timeout', 'The browser did not answer cdp in time.')

      return { result: { value: answer } }
    })

    return asked
  }

  it('замороженную Chrome вкладку будит до чтения: без этого чтение, которое ждёт сеть, не кончилось бы', async () => {
    const { hub, checks } = setup()

    await checks.read(read())

    const order = methods(hub)

    expect(order.indexOf('cdp Page.setWebLifecycleState')).toBeGreaterThan(
      order.indexOf('debugger.attach'),
    )
    expect(order.indexOf('cdp Page.setWebLifecycleState')).toBeLessThan(
      order.indexOf('cdp Runtime.evaluate'),
    )
  })

  it('страница молчит и на «1» - зависла: сбой, вкладка закрыта, следующая проверка открывает новую', async () => {
    const { hub, checks } = setup()

    answering(hub, [() => null, () => null])
    await expect(checks.read(read())).rejects.toThrow(/did not answer/)
    expect(hub.calls('tabs.close')).toHaveLength(1)

    // Процесс страницы убит до закрытия: иначе Chrome посадил бы в него и новую вкладку.
    const order = methods(hub)

    expect(order.indexOf('cdp Page.crash')).toBeGreaterThan(0)
    expect(order.indexOf('cdp Page.crash')).toBeLessThan(order.indexOf('tabs.close'))

    expect(await checks.read(read())).toBe('Teams')
    expect(hub.calls('tabs.open')).toHaveLength(2)
  })

  it('долгое выражение на живой странице - сбой, но вкладка та же', async () => {
    const { hub, checks } = setup()
    const asked = answering(hub, [() => null, () => 1])

    await expect(checks.read(read())).rejects.toThrow(/did not answer/)
    expect(asked[1]).toBe('1')
    expect(methods(hub)).not.toContain('cdp Page.crash')
    expect(await checks.read(read())).toBe('Teams')
    expect(hub.calls('tabs.open')).toHaveLength(1)
    expect(hub.calls('tabs.close')).toHaveLength(0)
    expect(hub.attached.size).toBe(0)
  })

  it('зависшую вкладку, которую человек смотрит сейчас, не закрывает', async () => {
    const { hub, checks } = setup()

    await checks.read(read())
    hub.tab('work', hub.calls('debugger.attach')[0]?.params['tabId'] as number)!.active = true
    answering(hub, [() => null, () => null])

    await expect(checks.read(read())).rejects.toThrow(/did not answer/)
    expect(hub.calls('tabs.close')).toHaveLength(0)
  })

  it('ошибка самого выражения вкладку не бракует', async () => {
    const { hub, checks } = setup()

    hub.cdp.set('Runtime.evaluate', () => ({ exceptionDetails: { text: 'Uncaught' } }))
    await expect(checks.read(read())).rejects.toThrow()
    expect(hub.calls('debugger.attach')).toHaveLength(1)
    expect(hub.calls('tabs.close')).toHaveLength(0)
  })

  it('чужой адрес и выключенный коннектор - отказ без вкладки', async () => {
    const { hub, checks } = setup()

    await expect(checks.read(read({ url: 'https://evil.test/' }))).rejects.toThrow(/not an allowed/)
    await expect(setup(false).checks.read(read())).rejects.toThrow(/turned off/)
    expect(methods(hub)).not.toContain('tabs.open')
  })

  it('два чтения одного адреса разом идут по очереди: одна вкладка, оба успешны', async () => {
    const { hub, checks } = setup()
    const both = await Promise.all([
      checks.read(read()),
      checks.read(read({ url: 'https://teams.microsoft.com/v2/other' })),
    ])

    expect(both).toEqual(['Teams | Chat', 'Teams | Chat'])
    expect(methods(hub).filter((method) => method === 'tabs.open')).toHaveLength(1)
    expect(hub.attached.size).toBe(0)
  })

  it('страница сама сверяет свой адрес в момент чтения', () => {
    const guarded = guardedExpression('https://teams.microsoft.com', 'document.title')

    expect(guarded).toContain('location.origin !== allowed')
    expect(guarded).toContain('"https://teams.microsoft.com"')
    expect(guarded).toContain('return await (document.title')
  })
})
