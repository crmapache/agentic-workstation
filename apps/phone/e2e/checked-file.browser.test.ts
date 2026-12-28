import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import type { Page, Browser } from 'playwright-core'
import { chromium } from 'playwright-core'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import type { ToolFeedItem } from '@shared/conversation-feed'

import type { Harness } from './ide-harness'
import { startHarness } from './ide-harness'
import { SHOTS, IPHONE, shotOf, VIEWPORT } from './phone-page'

/**
 * Файл, который ИИ собрался отправить людям (ADR 0302), на телефоне: ответ проверки приходит через
 * настоящий релей и встаёт карточкой словами - что это, кому и что нашёл проверяющий.
 */

const DIST = join(import.meta.dirname, '..', 'dist')

const check = (id: string, file: Record<string, string>): ToolFeedItem => ({
  id,
  kind: 'tool',
  name: 'mcp__workstation__check_file',
  input: { path: `/Users/someone/Downloads/${file['name'] ?? ''}` },
  action: {
    kind: 'mcp',
    server: 'workstation',
    tool: 'check_file',
    target: file['name'] ?? '',
    path: '',
  },
  status: file['status'] === 'ready' ? 'done' : 'error',
  result: {
    text: `${JSON.stringify({ checked: true, file: `aw://attachment/${id}`, ...file }, null, 2)}\n[Image]`,
    isError: file['status'] !== 'ready',
    truncated: false,
  },
  startedAt: 1,
  endedAt: 2,
  closedReason: null,
  parentToolUseId: null,
})

let ide: Harness

let browser: Browser

let page: Page

beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true })
  ide = await startHarness({ staticDir: DIST })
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

describe('файл для отправки людям на телефоне', () => {
  it('проверенный и непропущенный файл - карточками словами', async () => {
    await page.goto(ide.pairingUrl())
    await expect
      .poll(() => page.getByRole('button', { name: 'Pair' }).isEnabled(), { timeout: 10_000 })
      .toBe(true)
    await page.getByRole('button', { name: 'Pair' }).click()
    await ide.approve()
    await page.getByRole('button', { name: /secret-client/ }).click()
    await page.getByRole('button', { name: /Fix the login bug/ }).click()
    await page.getByText('Hi! How can I help?').waitFor()

    ide.push(
      check('f1', {
        name: 'Invoice MZ4 December.pdf',
        what: 'Invoice MZ4 for December 2026, USD 5,010',
        recipient: 'Vlad, Teams chat of the client',
        status: 'ready',
        verdict: 'Invoice MZ4 for December 2026, total USD 5,010.00.',
      }),
    )
    ide.push(
      check('f2', {
        name: 'invoice-final.txt',
        what: 'Invoice MZ4 for December 2026, USD 5,010',
        recipient: 'Vlad, Teams chat of the client',
        status: 'refused',
        verdict: 'This is the previous invoice: MZ3, November, USD 4,800.',
      }),
    )

    const cards = page.getByRole('region', { name: 'File to send' })

    await expect.poll(() => cards.count()).toBe(2)
    await expect
      .poll(() => cards.nth(0).innerText())
      .toMatch(/Checked[\s\S]*Invoice MZ4 December\.pdf/)
    await expect
      .poll(() => cards.nth(1).innerText())
      .toMatch(/Not passed[\s\S]*previous invoice: MZ3/)
    await cards.nth(1).scrollIntoViewIfNeeded()
    await shotOf(page)('checked-file')
  })
})
