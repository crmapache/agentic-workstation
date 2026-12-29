import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import type { Page, Browser } from 'playwright-core'
import { chromium } from 'playwright-core'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import type { InboxItem } from '@shared/inbox'
import { DAY_MS, HOUR_MS } from '@shared/time-units'

import { blankItem } from '../../desktop/src/main/inbox/inbox-items'
import { InboxService } from '../../desktop/src/main/inbox/inbox-service'
import type { StoredInbox } from '../../desktop/src/main/inbox/inbox-service'
import type { AskProvider } from '../../desktop/src/main/providers/ask-provider'
import type { JsonFile } from '../../desktop/src/main/storage/json-file'
import { InboxTidyDesk } from '../../desktop/src/main/inbox/tidy/tidy-desk'
import type { AskOnceResult } from '../../desktop/src/main/providers/run-stream/ask-once'
import type { Harness } from './ide-harness'
import { startHarness } from './ide-harness'
import { SHOTS, IPHONE, shotOf, VIEWPORT } from './phone-page'

/**
 * Уборка ленты ИИ с телефона насквозь (ADR 0290): кнопка у открытых, ход и отмена, итог с «Undo»,
 * причина у закрытого и возврат одного, и палец уведомлению (ADR 0308) - через настоящий релей, мост и ленту IDE. Подставлена только
 * модель: её ответ приходит, когда скажет тест.
 */

const DIST = join(import.meta.dirname, '..', 'dist')

let ide: Harness

let browser: Browser

let page: Page

let inbox: InboxService

/** Ответы модели, которых ждёт IDE: последний - на последний вопрос. */
const waiting: ((result: AskOnceResult) => void)[] = []

const now = Date.now()

const shown = (title: string, ago: number, patch: Partial<InboxItem> = {}) =>
  blankItem({
    kind: 'message',
    title,
    source: 'Calendar',
    createdAt: now - ago,
    deliverAt: now - ago,
    arrivedAt: now - ago,
    ...patch,
  })

/** Закрыть всё, о чём спросили, кроме названного. */
const clearAllBut = (kept: string) => {
  const asked = inbox
    .all()
    .filter((item) => item.doneAt === 0 && item.kind !== 'question')
    .map((item, index) => ({
      key: `n${index + 1}`,
      why: 'The meeting is over',
      clear: item.title !== kept,
    }))

  waiting.shift()?.({ text: '', output: { notifications: asked } })
}

beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true })
  ide = await startHarness({ staticDir: DIST })

  const stored: StoredInbox = {
    items: [
      shown('PR #43: fix the tests on Windows?', HOUR_MS, { source: 'Pull requests' }),
      shown('Which release goes first?', 2 * HOUR_MS, {
        kind: 'question',
        tone: 'attention',
        source: 'Release',
      }),
      shown('Daily standup', DAY_MS, { kind: 'reminder', body: 'In 5 min' }),
      shown('Trilon did not sync', DAY_MS + HOUR_MS, { tone: 'attention' }),
      shown('Mail watcher', DAY_MS + 2 * HOUR_MS, { kind: 'failure', tone: 'danger' }),
    ],
  }
  const file = { read: () => Promise.resolve(stored), write: () => Promise.resolve() }

  inbox = await InboxService.load(file as unknown as JsonFile<StoredInbox>, {
    onState: () => ide.service.inboxChanged(),
    onArrived: () => undefined,
  })

  const ask: AskProvider = () =>
    new Promise<AskOnceResult>((resolve) => {
      waiting.push(resolve)
    })
  const tidy = new InboxTidyDesk({
    items: () => inbox.all(),
    clear: (chosen) => inbox.tidyAway(chosen),
    putBack: (ids, keep) => inbox.putBack(ids, keep),
    changed: () => inbox.announce(),
    ask,
    choice: () => ({ provider: 'claude', model: '' }),
    cwd: '/tmp/aw-tidy',
    place: () => ({
      now: Date.now(),
      projectOf: () => null,
      sources: { task: () => undefined, runs: () => [], cards: () => [], calendars: () => [] },
    }),
  })

  inbox.tidy = tidy
  ide.ide.ports.inbox = {
    revision: 1,
    sources: {
      items: () => inbox.all(),
      act: (request) => inbox.act(request),
      dismiss: (ids) => inbox.dismiss(ids),
      markRead: (ids) => inbox.markRead(ids),
      rate: (itemId, rating) => inbox.rate(itemId, rating),
      remind: (request) => inbox.remind(request),
      clearDone: () => inbox.clearDone(),
      tidy: {
        view: () => tidy.view(),
        start: () => tidy.start(),
        drop: () => tidy.drop(),
        undo: () => tidy.undo(),
        putBack: (itemId) => inbox.putBack([itemId], true),
      },
      cardOf: () => Promise.resolve(null),
    },
  }
  ide.service.inboxChanged()
  browser = await chromium.launch({ headless: true })
  page = await (
    await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      userAgent: IPHONE,
    })
  ).newPage()
})

afterAll(async () => {
  await browser?.close()
  await ide?.close()
})

const button = (name: string | RegExp) => page.getByRole('button', { name })

describe('уборка ленты с телефона', () => {
  it('идёт с отменой, закрывает лишнее, «Undo» возвращает', async () => {
    const shot = shotOf(page)

    await page.goto(ide.pairingUrl())
    await button('Pair').click()
    await ide.approve()
    await button(/secret-client/).waitFor()
    await button(/^Inbox|^Notifications/)
      .first()
      .click()
    await page.getByText('Daily standup').waitFor()
    await shot('tidy-list')

    await button('Clean up').click()
    await page.getByText('AI is picking what still matters').waitFor()
    await shot('tidy-working')
    expect(await button('Clean up').isDisabled()).toBe(true)

    await button('Cancel').click()
    await page.getByText('AI is picking what still matters').waitFor({ state: 'detached' })
    waiting.length = 0

    await button('Clean up').click()
    await expect.poll(() => waiting.length).toBe(1)
    clearAllBut('PR #43: fix the tests on Windows?')
    await page.getByText('Cleared 3 that no longer matter').waitFor()
    await shot('tidy-done')

    const open = page.getByRole('region', { name: 'Open' })

    expect(await open.getByText('Which release goes first?').count()).toBe(1)
    expect(await open.getByText('Daily standup').count()).toBe(0)

    await button('Undo').click()
    await open.getByText('Daily standup').waitFor()
  }, 120_000)

  it('закрытое говорит почему и возвращается одно', async () => {
    const shot = shotOf(page)

    await button('Clean up').click()
    await expect.poll(() => waiting.length).toBe(1)
    clearAllBut('PR #43: fix the tests on Windows?')
    await page.getByText('Cleared 3 that no longer matter').waitFor()
    await page.getByText('Daily standup').click()
    await page.getByText('The meeting is over').waitFor()
    await shot('tidy-item')

    await button('Put back').click()
    await button('Dismiss').waitFor()
    expect(inbox.all().find((item) => item.title === 'Daily standup')).toMatchObject({
      doneAt: 0,
      keep: true,
    })
  }, 120_000)
})

describe('палец с телефона', () => {
  it('ставится, меняется и снимается; лента IDE знает последний', async () => {
    const shot = shotOf(page)
    const ratingOf = () => inbox.all().find((item) => item.title === 'Daily standup')?.rating
    const isPressed = (name: string) =>
      page.getByRole('button', { name, exact: true, pressed: true }).waitFor()

    await page.getByRole('button', { name: 'Not useful', exact: true }).click()
    await isPressed('Not useful')
    await expect.poll(ratingOf).toBe('down')
    await shot('rating-down')

    await page.getByRole('button', { name: 'Useful', exact: true }).click()
    await isPressed('Useful')
    await expect.poll(ratingOf).toBe('up')

    await page.getByRole('button', { name: 'Useful', exact: true }).click()
    await expect.poll(ratingOf).toBeNull()
    await page.getByRole('button', { name: 'Useful', exact: true, pressed: false }).waitFor()
  }, 120_000)
})
