import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import type { Page, Browser } from 'playwright-core'
import { chromium } from 'playwright-core'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import type { CapsuleView, CapsuleAction } from '@shared/computer'
import type { ScenarioQueue } from '@shared/scenario-queues'

import { fakeDesk } from '../../desktop/src/main/remote/__fixtures__/fake-desk'
import { QUEUE } from '../../desktop/src/main/remote/__fixtures__/fake-ide'
import type { Harness } from './ide-harness'
import { startHarness } from './ide-harness'
import { SHOTS, IPHONE, shotOf, VIEWPORT } from './phone-page'

/**
 * Стол IDE с телефона насквозь (ADR 0259): полоса Computer Use с паузой, «разрешать всегда» у
 * вопроса разговора, вкладка (закрепить) в настройках разговора, «сделано» и закрыть у очереди -
 * через настоящий релей и мост IDE с подделками сервисов.
 */

const DIST = join(import.meta.dirname, '..', 'dist')

let ide: Harness

let browser: Browser

let page: Page

const pressed: CapsuleAction[] = []

const capsule: { view: CapsuleView | null } = {
  view: {
    owner: { provider: 'claude', project: { name: 'secret-client', home: false } },
    state: 'working',
    activity: { kind: 'intent', text: 'Open the report in Safari' },
    ask: null,
    call: null,
  },
}

beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true })
  ide = await startHarness({ staticDir: DIST })
  ide.ide.ports.desk = fakeDesk({
    computer: {
      view: () => capsule.view,
      holding: () => null,
      control: (action) => {
        pressed.push(action)

        if (capsule.view && action === 'pause') capsule.view = { ...capsule.view, state: 'paused' }
        if (capsule.view && action === 'start') {
          capsule.view = { ...capsule.view, state: 'working', permit: null }
        }

        ide.service.computerChanged()

        return capsule.view
      },
    },
  })
  ide.service.computerChanged()
  browser = await chromium.launch({ headless: true })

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
})

const callsOf = (name: string) =>
  ide.ide.calls.filter((call) => call.name === name).map((call) => call.args)

describe('стол IDE на телефоне', () => {
  it('Computer Use, «разрешать всегда», вкладка, очередь', async () => {
    const shot = shotOf(page)

    await page.goto(ide.pairingUrl())
    await page.getByRole('button', { name: 'Pair' }).click()
    await ide.approve()
    await page.getByText('Claude is using the screen').first().waitFor()
    await shot('desk-computer')

    // ИИ просит экран (ADR 0322): «начать» с телефона - то же, что в капсуле.
    const working = capsule.view as CapsuleView

    capsule.view = {
      ...working,
      state: 'ready',
      activity: null,
      permit: {
        step: { kind: 'intent', text: 'Attach the December report to PROJ-214' },
        at: 1,
        startsAt: null,
        isCompact: false,
      },
    }
    ide.service.computerChanged()
    await page.getByText('Claude wants the screen').first().waitFor()
    await shot('desk-asking')
    await page.getByRole('button', { name: 'Start' }).first().click()
    await page.getByText('Claude is using the screen').first().waitFor()
    expect(pressed.splice(0)).toEqual(['start'])

    await page.getByRole('button', { name: 'Pause' }).first().click()
    await page.getByRole('button', { name: 'Resume' }).first().waitFor()
    expect(pressed).toEqual(['pause'])

    await page.getByRole('button', { name: /secret-client/ }).click()
    await page.getByText('Fix the login bug').click()
    ide.ask()
    await page.getByRole('button', { name: 'Always allow' }).waitFor()
    await shot('desk-always')
    await page.getByRole('button', { name: 'Always allow' }).click()
    await expect
      .poll(() => callsOf('respond').at(-1)?.[2])
      .toEqual({ kind: 'permission', decision: { behavior: 'allowAlways' } })

    ide.update({ pending: null, status: 'idle', pendingCount: 0 })
    await page.getByRole('button', { name: 'Conversation settings' }).click()
    await page.getByRole('button', { name: 'Pin' }).waitFor()
    await shot('desk-tab')
    await page.getByRole('button', { name: 'Pin' }).click()
    await expect.poll(() => callsOf('pin').at(-1)).toEqual([expect.any(String), true])
    await page.getByRole('button', { name: 'Close' }).first().click()
    await page.goBack()

    const failed: ScenarioQueue = {
      ...QUEUE,
      hold: { reason: 'failed', itemId: 'i1', at: 1 },
      items: [
        { ...(QUEUE.items[0] as ScenarioQueue['items'][number]), state: 'failed' },
        {
          ...(QUEUE.items[0] as ScenarioQueue['items'][number]),
          id: 'i2',
          runId: '',
          state: 'waiting',
        },
      ],
    }

    ide.ide.queues.queues = [failed]
    ide.service.queuesChanged()
    await page.getByText('Cleanup').first().click()
    await page.getByRole('button', { name: 'Mark done' }).waitFor()
    await shot('desk-queue')
    await page.getByRole('button', { name: 'Mark done' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Mark done' }).click()
    await expect
      .poll(() => callsOf('scenarios.act').at(-1))
      .toEqual(['q1', { kind: 'markDone', itemId: 'i1' }])

    await page.getByRole('button', { name: 'Close the queue' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Close the queue' }).click()
    await expect.poll(() => callsOf('scenarios.act').at(-1)).toEqual(['q1', { kind: 'close' }])
  }, 600_000)
})
