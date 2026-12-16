import { it, vi, expect, describe, afterEach } from 'vitest'

import { BrowserError } from './browser-error'
import type { HeldTab } from './browser-sessions'
import type { Page } from './page'
import { PageWatch, waitedText, pageWaitPlan, PAGE_AFTER_ACTION } from './page-settle'

/**
 * Страница понарошку со своими часами: счёт перемен DOM - функция времени (mutations), сон руки
 * двигает часы. fail - чем ответить на вопрос о счёте вместо числа.
 */
const fakePage = (mutations: (at: number) => number, fail?: (at: number) => Error | null) => {
  let now = 0
  const asked: string[] = []

  vi.spyOn(Date, 'now').mockImplementation(() => now)

  const page = {
    tab: {} as HeldTab,
    signal: undefined,
    motion: {
      sleep: (ms: number) => {
        now += Math.max(0, ms)

        return Promise.resolve()
      },
    },
    waitForLoad: (ms: number) => {
      now += Math.min(ms, 200)

      return Promise.resolve(true)
    },
    cdp: (method: string) => {
      asked.push(method)

      if (method === 'Page.getFrameTree')
        return Promise.resolve({ frameTree: { frame: { id: 'F' } } })
      if (method === 'Page.createIsolatedWorld') return Promise.resolve({ executionContextId: 7 })

      const error = fail?.(now)

      return error ? Promise.reject(error) : Promise.resolve({ result: { value: mutations(now) } })
    },
  } as unknown as Page

  return { page, asked }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('страница успокоилась (ADR 0216)', () => {
  it('после действия: перемены и тишина - ответ сразу, а не по таймеру', async () => {
    // Клик перерисовал страницу за первые 100 мс, дальше тихо.
    const { page } = fakePage((at) => (at < 100 ? 0 : 40))
    const watch = await PageWatch.start(page)
    const settled = await watch.settle(PAGE_AFTER_ACTION)

    expect(settled.end).toBe('settled')
    expect(settled.hasChanged).toBe(true)
    expect(settled.ms).toBeLessThan(500)
  })

  it('после действия без перемен ждёт недолго', async () => {
    const { page } = fakePage(() => 3)
    const settled = await (await PageWatch.start(page)).settle(PAGE_AFTER_ACTION)

    expect(settled.end).toBe('still')
    expect(settled.ms).toBeLessThan(400)
  })

  it('часы на странице - мелочь: одна-две перемены за опрос ожидание не кончают', async () => {
    const { page } = fakePage((at) => Math.floor(at / 1000))
    const settled = await (await PageWatch.start(page)).settle(pageWaitPlan(3000))

    expect(settled.end).toBe('cap')
    expect(settled.hasChanged).toBe(false)
    expect(waitedText(settled, 3000)).toBe('Waited 3 s; nothing changed on the page.')
  })

  it('просьба подождать: данные пришли через секунду - ответ вскоре после, не через десять', async () => {
    const { page } = fakePage((at) => (at < 1000 ? 0 : 120))
    const settled = await (await PageWatch.start(page)).settle(pageWaitPlan(10_000))

    expect(settled.end).toBe('settled')
    expect(settled.ms).toBeGreaterThanOrEqual(2000)
    expect(settled.ms).toBeLessThan(2200)
    expect(waitedText(settled, 10_000)).toMatch(/^The page changed and settled after 2(\.\d)? s/)
  })

  it('переход на другой документ - перемена: мир скриптов создаётся заново на новой странице', async () => {
    const gone = new BrowserError('cdp', 'Execution context was destroyed.')
    const { page, asked } = fakePage(
      () => 0,
      (at) => (at >= 80 && at < 160 ? gone : null),
    )
    const settled = await (await PageWatch.start(page)).settle(PAGE_AFTER_ACTION)

    expect(settled.hasChanged).toBe(true)
    expect(asked.filter((method) => method === 'Page.createIsolatedWorld')).toHaveLength(2)
  })

  it('страница не даёт скрипт: после действия не ждёт, просьбу подождать выполняет по часам', async () => {
    const blind = new BrowserError('cdp', 'Cannot access a chrome:// URL')
    const { page } = fakePage(
      () => 0,
      () => blind,
    )
    const quick = await (await PageWatch.start(page)).settle(PAGE_AFTER_ACTION)

    expect(quick).toMatchObject({ isBlind: true, ms: 0 })

    const waited = await (await PageWatch.start(page)).settle(pageWaitPlan(2000))

    expect(waited.ms).toBe(2000)
    expect(waitedText(waited, 2000)).toBe('Waited 2 s.')
  })
})
