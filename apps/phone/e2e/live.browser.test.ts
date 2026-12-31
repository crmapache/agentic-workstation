import { mkdirSync } from 'node:fs'
import { rm, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Page, Browser } from 'playwright-core'
import { chromium } from 'playwright-core'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import type { CapsuleView } from '@shared/computer'
import type { FeedItem } from '@shared/conversation-feed'

import type { LiveSource, LivePicture } from '@agentic-workstation/live-view/view'

import { LiveDesk } from '../../desktop/src/main/live-view/live-desk'
import type { LiveLook, LiveSourcePort } from '../../desktop/src/main/live-view/live-view.types'
import { RecordingDesk } from '../../desktop/src/main/recordings/recording-desk'
import { RecordingStore } from '../../desktop/src/main/recordings/recording-store'
import { fakeDesk } from '../../desktop/src/main/remote/__fixtures__/fake-desk'
import { PROJECT_PATH, CONVERSATION_ID } from '../../desktop/src/main/remote/__fixtures__/fake-ide'
import type { Harness } from './ide-harness'
import { startHarness } from './ide-harness'
import { SHOTS, IPHONE, shotOf, VIEWPORT } from './phone-page'

/**
 * Живое окошко и запись работы ИИ на телефоне насквозь (ADR 0310, 0311): кадры - через настоящий релей и
 * мост IDE с настоящими столом картинки, записью и её хранилищем; источник кадров подставной.
 */

const DIST = join(import.meta.dirname, '..', 'dist')

class FakeSource implements LiveSourcePort {
  now: LiveLook | null = null
  /** Кадров до телефона дошло столько, сколько отсюда ушло смотрящим. */
  readonly takers = new Set<(picture: LivePicture) => void>()
  private readonly listeners = new Set<(id: string) => void>()

  constructor(readonly kind: LiveSource) {}

  look = (id: string) => (id === CONVERSATION_ID ? this.now : null)
  open = (_id: string, _wish: unknown, take: (picture: LivePicture) => void) => {
    this.takers.add(take)

    return () => this.takers.delete(take)
  }
  onChange = (listener: (id: string) => void) => {
    this.listeners.add(listener)

    return () => this.listeners.delete(listener)
  }
  turn(now: LiveLook | null) {
    this.now = now
    for (const listener of this.listeners) listener(CONVERSATION_ID)
  }
  shoot(jpeg: Uint8Array | null, pointer: LivePicture['pointer'] = null) {
    for (const take of this.takers) take({ jpeg, pointer })
  }
}

const tab = new FakeSource('browser')
const screen = new FakeSource('computer')
const capsule: { view: CapsuleView | null } = { view: null }

let ide: Harness
let browser: Browser
let page: Page
let dir = ''
let store: RecordingStore
let recorder: RecordingDesk
let isWorking = true

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true })
  dir = await mkdtemp(join(tmpdir(), 'aw-live-'))
  store = await RecordingStore.open(dir)

  const sources = [screen, tab]
  const desk = new LiveDesk(sources, () => isWorking)

  recorder = new RecordingDesk({
    live: desk,
    sources,
    store,
    chat: () => ({ projectPath: PROJECT_PATH, sessionId: 's1', isWorking }),
    isOn: () => true,
    shrink: (jpeg) => jpeg,
  })
  ide = await startHarness({
    staticDir: DIST,
    live: { desk, recordings: store, shrink: (jpeg) => jpeg },
  })
  store.onChange = () => ide.service.panelChanged()
  ide.ide.ports.desk = fakeDesk({
    computer: {
      view: () => capsule.view,
      holding: () => (capsule.view ? CONVERSATION_ID : null),
      control: () => capsule.view,
    },
  })
  browser = await chromium.launch({
    headless: true,
    args: process.env['AW_HOLD'] ? ['--remote-debugging-port=9333'] : [],
  })

  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: IPHONE,
  })

  page = await context.newPage()
})

afterAll(async () => {
  await browser?.close()
  await ide?.close()
  await rm(dir, { recursive: true, force: true })
})

/** Настоящие JPEG похожей страницы: шапка, поле и бегущая полоса. */
const framesOf = async (count: number, tint: string): Promise<Uint8Array[]> => {
  const context = await browser.newContext({ viewport: { width: 1120, height: 560 } })
  const sample = await context.newPage()
  const shots: Uint8Array[] = []

  for (let index = 0; index < count; index += 1) {
    await sample.setContent(`<body style="margin:0;font:22px sans-serif;background:${tint}">
      <div style="background:#ddd;padding:18px 40px">Tickets Madrid - Barcelona</div>
      <h1 style="padding:0 40px">Choose a train</h1>
      <div style="margin:0 40px;width:${(index + 1) * 90}px;height:60px;background:#d33"></div></body>`)
    shots.push(await sample.screenshot({ type: 'jpeg', quality: 55 }))
  }

  await context.close()

  return shots
}

/** Форма последнего нарисованного кадра: наши - вдвое шире, чем выше, а до первого кадра поле 16:10. */
const drawnRatio = () =>
  page.evaluate(() =>
    Number(
      document
        .querySelector('canvas')
        ?.closest<HTMLElement>('[style*="--live-ratio"]')
        ?.style.getPropertyValue('--live-ratio')
        .trim() ?? 0,
    ),
  )

/** Остановиться для замера: тест держит экран, пока не появится файл (AW_HOLD). */
const hold = async (name: string) => {
  if (!process.env['AW_HOLD']) return

  const { existsSync } = await import('node:fs')

  await page.evaluate((title) => {
    document.title = title
  }, `aw-${name}`)
  while (!existsSync(join(process.env['AW_HOLD'], `${name}.go`))) await wait(200)
}

const item: FeedItem = {
  id: 'toolu_live',
  kind: 'tool',
  name: 'mcp__browser-chrome__click',
  input: {},
  action: { kind: 'mcp', server: 'browser-chrome', tool: 'click', target: '', path: '' },
  status: 'done',
  result: { text: 'ok', isError: false, truncated: false },
  startedAt: 1,
  endedAt: 2,
  closedReason: null,
  parentToolUseId: null,
}

describe('живое окошко и запись на телефоне', () => {
  it('страница, экран с кнопками, крупно, конец хода и запись', async () => {
    const shot = shotOf(page)
    const pages = await framesOf(10, 'white')
    const screens = await framesOf(3, 'lightblue')

    await page.goto(ide.pairingUrl())
    await page.getByRole('button', { name: 'Pair' }).click()
    await ide.approve()
    await page.getByRole('button', { name: /secret-client/ }).click()
    await page.getByText('Fix the login bug').click()
    ide.update({ status: 'running' })

    tab.turn({ isPaused: false, title: 'Tickets', host: 'renfe.com' })
    ide.push(item)
    recorder.heard({ conversationId: CONVERSATION_ID, upserts: [item] })
    await expect.poll(() => tab.takers.size).toBe(2)

    for (const jpeg of pages) {
      tab.shoot(jpeg)
      await wait(250)
    }

    await page.getByText('renfe.com · Tickets').waitFor()
    await expect.poll(drawnRatio).toBe(2)
    await shot('live-browser')
    await hold('browser')

    // Взялся за экран: та же рамка, другая картинка и кнопки капсулы; полосы под шапкой нет.
    capsule.view = {
      owner: { provider: 'claude', project: { name: 'secret-client', home: false } },
      state: 'working',
      activity: { kind: 'intent', text: 'Open the report in Safari' },
      ask: null,
      call: null,
    }
    ide.service.computerChanged()
    screen.turn({ isPaused: false, title: '', host: '' })
    await expect.poll(() => screen.takers.size).toBe(2)
    for (const jpeg of screens) {
      screen.shoot(jpeg, { x: 0.4, y: 0.5, presses: 1 })
      await wait(250)
    }
    await page.getByText('AI is working on the screen').waitFor()
    await page.getByRole('button', { name: 'Stop', exact: true }).first().waitFor()
    expect(await page.getByText('is using the screen').count()).toBe(0)
    await shot('live-screen')
    await hold('screen')

    await page.getByRole('button', { name: 'Show it full screen' }).click()
    await wait(300)
    await shot('live-full')
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click()

    // Другой экран этой IDE: окошка нет, полоса на месте и ведёт обратно в разговор.
    await page.goBack()
    await page.getByText('Claude is using the screen').waitFor()
    await shot('live-bar')
    await hold('bar')
    await page.getByText('Claude is using the screen').click()
    await page.getByText('Fix the login bug').first().waitFor()

    // Ход кончился: окошка нет, под вызовом - запись.
    capsule.view = null
    ide.service.computerChanged()
    screen.turn(null)
    tab.turn(null)
    isWorking = false
    recorder.conversationsChanged()
    ide.update({ status: 'idle' })
    await recorder.shutdown()
    await page.getByText('Recording', { exact: true }).waitFor()
    await expect.poll(drawnRatio).toBe(2)
    await shot('live-recording')
    await hold('recording')

    await page.getByRole('button', { name: /Recording/ }).click()
    await expect
      .poll(() => page.locator('input[type=range]').inputValue().then(Number))
      .toBeGreaterThan(500)
    // Скорость листается нажатиями: 1×, дальше 1.5× и 2×.
    await page.getByRole('button', { name: 'Speed: 1×' }).click()
    await page.getByRole('button', { name: 'Speed: 1.5×' }).click()
    await page.getByRole('button', { name: 'Speed: 2×' }).waitFor()
    await shot('live-player')
    await hold('player')
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click()

    // Файл стёрли мимо IDE: открыли - «недоступна», и карточка дальше говорит то же.
    await rm(join(dir, store.of(PROJECT_PATH)[0]?.id ?? 'none'), { recursive: true })
    await page.getByRole('button', { name: /Recording/ }).click()
    await page.getByRole('dialog').getByText('Recording is no longer available').waitFor()
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click()
    await page.getByText('Recording is no longer available').waitFor()
    await shot('live-gone')
    await hold('gone')
  })
})
