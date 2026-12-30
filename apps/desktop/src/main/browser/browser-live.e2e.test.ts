import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import type { LivePicture } from '@agentic-workstation/live-view/view'

import { BrowserAgent } from './browser-agent'
import type { AgentCall } from './browser-agent'
import { BrowserLive } from './browser-live'
import { click } from './page-actions'
import { screenshot } from './page-shot'
import { callOf } from './__fixtures__/fake-hub'
import { liveChrome } from './__fixtures__/live-chrome'
import type { LiveChrome } from './__fixtures__/live-chrome'

/**
 * Живая картинка вкладки агента (ADR 0310) на живом Chromium с собранным расширением:
 *
 *   pnpm --filter @agentic-workstation/browser-extension build
 *   AGENTIC_WORKSTATION_BROWSER_E2E=1 pnpm --filter @agentic-workstation/desktop exec vitest run src/main/browser/browser-live.e2e.test.ts
 */

const running = await liveChrome()

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Размер JPEG из его заголовка (SOF0-SOF2). */
const sizeOf = (jpeg: Uint8Array): string => {
  const view = new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength)

  for (let at = 2; at < jpeg.length; at += 2 + view.getUint16(at + 2)) {
    const marker = view.getUint8(at + 1)

    if (marker >= 0xc0 && marker <= 0xc2)
      return `${view.getUint16(at + 7)}x${view.getUint16(at + 5)}`
  }

  return ''
}

describe.skipIf(!running)('живая картинка вкладки агента', () => {
  const chrome = running as LiveChrome
  const call: AgentCall = { ...callOf('p-live', 'live'), projectPath: '/work/project' }
  const live = new BrowserLive()
  let agent: BrowserAgent
  let pictures: LivePicture[] = []

  beforeAll(() => {
    agent = new BrowserAgent(chrome.hubs.installed, { live })
  })

  afterAll(async () => {
    await agent.dispose()
    await chrome.close()
  })

  const sizes = () => [...new Set(pictures.flatMap(({ jpeg }) => (jpeg ? [sizeOf(jpeg)] : [])))]
  /** Кадров за столько миллисекунд. */
  const during = async (ms: number, work: () => Promise<unknown> = () => Promise.resolve()) => {
    pictures = []
    await Promise.all([wait(ms), work()])

    return pictures.length
  }

  it('фоновая вкладка идёт в окошко: стоит - кадров нет, движется - не чаще, чем просили', async () => {
    const page = await agent.open(call, `${chrome.base}/first`)
    const close = live.open('live', { width: 800, gapMs: () => 100 }, (picture) =>
      pictures.push(picture),
    )

    expect(await during(600)).toBeGreaterThan(0)
    expect(await during(600)).toBe(0)
    expect(live.look('live')).toMatchObject({ title: '/first', isPaused: false })

    await page.cdp('Runtime.evaluate', {
      expression: `(() => {
        const box = document.body.appendChild(document.createElement('div'))
        box.style.cssText = 'position:absolute;top:200px;width:80px;height:80px;background:red'
        let x = 0
        const step = () => { box.style.left = (x += 5) % 600 + 'px'; window.raf = requestAnimationFrame(step) }
        step()
      })()`,
    })
    const moving = await during(2000)

    expect(moving).toBeGreaterThan(12)
    expect(moving).toBeLessThan(26)

    const usual = sizes()

    // Снимки модели - видимая часть, вся страница, область: в окошке ни одного их кадра.
    await during(1500, async () => {
      await screenshot(page, { kind: 'view' })
      await screenshot(page, { kind: 'page' })
      await screenshot(page, { kind: 'view' })
      await screenshot(page, { kind: 'area', from: { x: 10, y: 10 }, to: { x: 200, y: 120 } })
    })
    expect(usual).toHaveLength(1)
    expect(sizes()).toEqual(usual)

    // Переход на другую страницу трансляцию не рвёт.
    await page.cdp('Page.navigate', { url: `${chrome.base}/second` })
    expect(await during(900)).toBeGreaterThan(0)
    expect(live.look('live')).toMatchObject({ title: '/second' })

    // Курсор агента едет - кадры идут.
    const moved = await during(900, async () => {
      await click(page, { x: 300, y: 300 })
    })

    expect(moved).toBeGreaterThan(2)

    close()
    expect(await during(500)).toBe(0)
  }, 30_000)
})
