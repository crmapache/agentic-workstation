import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import type { Page, Browser } from 'playwright-core'
import { chromium } from 'playwright-core'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import { PROJECT_PATH } from '../../desktop/src/main/remote/__fixtures__/fake-ide'
import {
  buttonOf,
  noticeOf,
  fakeInbox,
} from '../../desktop/src/main/remote/__fixtures__/fake-inbox'
import type { Harness } from './ide-harness'
import { startHarness } from './ide-harness'
import { SHOTS, IPHONE, shotOf, VIEWPORT } from './phone-page'

/**
 * Уведомления IDE на телефоне насквозь (ADR 0243, 0245): вкладка Inbox с числом ждущих, лента
 * открытых и закрытых (ход запуска кнопкой run - словом), экран уведомления с кнопками и нажатие
 * run со словами человека, ответ на разрешение хранилища (ADR 0257) - через настоящий релей и мост
 * IDE с подделкой ленты.
 */

const DIST = join(import.meta.dirname, '..', 'dist')

let ide: Harness

let browser: Browser

let page: Page

let pressed: unknown[][] = []

beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true })
  ide = await startHarness({ staticDir: DIST })

  const inbox = fakeInbox()

  pressed = inbox.calls

  inbox.state.items.push(
    noticeOf({
      id: '0e0b5a54-7a51-4f43-9d0e-6a1c2b3d4e01',
      title: 'Draft reply for Anna is ready',
      body: 'Anna asked about the **release date**. The draft says Friday.',
      source: 'Teams watcher',
      tone: 'attention',
      origin: { kind: 'task', taskId: 't1', runId: 'r1' },
      actions: [
        buttonOf({
          id: 'b0',
          kind: 'run',
          label: 'Send it',
          primary: true,
          run: { kind: 'task', taskId: 't1', text: 'Send draft 2 to Anna' },
        }),
        buttonOf({ id: 'b1', kind: 'open', label: 'Open card', value: 'aw://tracker/card/c12' }),
        buttonOf({ id: 'b2', kind: 'dismiss', label: 'Skip' }),
      ],
    }),
    noticeOf({
      id: '0e0b5a54-7a51-4f43-9d0e-6a1c2b3d4e02',
      kind: 'failure',
      tone: 'danger',
      title: 'Mail watcher',
      source: 'Mail watcher',
      body: '',
      reason: 'checkFailed',
      detail: 'Exit code 2: token expired',
      origin: { kind: 'task', taskId: 't2', runId: '' },
      actions: [
        buttonOf({
          id: 'run',
          kind: 'run',
          primary: true,
          run: { kind: 'task', taskId: 't2', text: '' },
        }),
      ],
    }),
    noticeOf({
      id: '0e0b5a54-7a51-4f43-9d0e-6a1c2b3d4e04',
      kind: 'permission',
      tone: 'attention',
      title: 'Claude Code · Insurance wants to change “Insurance portal”',
      body: 'The AI asks to change this Vault entry. Nothing changes until you press Apply.',
      source: 'Claude Code · Insurance',
      tool: 'Vault',
      detail: 'username: anna@example.com → 201630501\n+ field Account email: anna@example.com',
      actions: [
        buttonOf({ id: 'yes', kind: 'allow', label: 'Apply', value: 'yes', primary: true }),
        buttonOf({ id: 'no', kind: 'deny', label: 'Deny' }),
      ],
    }),
    noticeOf({
      id: '0e0b5a54-7a51-4f43-9d0e-6a1c2b3d4e05',
      kind: 'permission',
      tone: 'attention',
      title: 'Release watcher',
      source: 'Release watcher',
      tool: 'Bash',
      detail: Array.from({ length: 60 }, (_, line) => `echo "step ${line}"`).join('\n'),
      detailCut: true,
      origin: { kind: 'task', taskId: 't3', runId: 'r3' },
      actions: [
        buttonOf({ id: 'allow', kind: 'allow', primary: true }),
        buttonOf({ id: 'deny', kind: 'deny' }),
        buttonOf({ id: 'showRun', kind: 'showRun' }),
      ],
    }),
    noticeOf({
      id: '0e0b5a54-7a51-4f43-9d0e-6a1c2b3d4e03',
      title: 'Digest of Teams',
      body: 'Nothing urgent.',
      source: 'Teams watcher',
      quiet: true,
      doneAt: 2000,
      readAt: 2000,
      outcome: 'Send it',
      progress: { state: 'queued', runId: '', at: 2000 },
    }),
  )
  inbox.state.cards.set('aw://tracker/card/c12', { projectPath: PROJECT_PATH, cardId: 'c12' })
  ide.ide.ports.inbox = { sources: inbox.sources, revision: 1 }
  ide.service.inboxChanged()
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

describe('уведомления на телефоне', () => {
  it('лента и экран уведомления', async () => {
    const shot = shotOf(page)

    await page.goto(ide.pairingUrl())
    await page.getByRole('button', { name: 'Pair' }).click()
    await ide.approve()
    await page.getByRole('button', { name: /secret-client/ }).waitFor()
    await page
      .getByRole('button', { name: /^Inbox|^Notifications/ })
      .first()
      .click()
    await page.getByText('Draft reply for Anna is ready').waitFor()
    await shot('notices-list')

    await page.getByText('Draft reply for Anna is ready').click()
    await page.getByRole('button', { name: 'Send it' }).waitFor()
    await shot('notices-item')
    expect(await page.getByRole('button', { name: 'Send it' }).count()).toBe(1)

    await page.getByRole('textbox').fill('Friday is fine')
    await page.getByRole('button', { name: 'Send it' }).click()
    await expect
      .poll(() => pressed.find((call) => call[0] === 'act'))
      .toEqual([
        'act',
        {
          itemId: '0e0b5a54-7a51-4f43-9d0e-6a1c2b3d4e01',
          actionId: 'b0',
          text: 'Friday is fine',
          answers: null,
        },
      ])
  }, 600_000)

  it('разрешение: Apply жмётся, длинное свёрнуто и разрешается, как в окне (ADR 0307)', async () => {
    const shot = shotOf(page)

    await page.goBack()
    await page.getByText('Insurance portal').click()

    const apply = page.getByRole('button', { name: 'Apply' })

    await apply.waitFor()
    await shot('notices-permission')
    expect(await apply.isEnabled()).toBe(true)
    expect(await page.getByRole('button', { name: 'Deny' }).isEnabled()).toBe(true)
    expect(await page.getByRole('button', { name: 'Dismiss' }).count()).toBe(0)
    expect(await page.getByText('only at the computer').count()).toBe(0)

    await apply.click()
    await expect
      .poll(() => pressed.filter((call) => call[0] === 'act').at(-1)?.[1])
      .toMatchObject({ itemId: '0e0b5a54-7a51-4f43-9d0e-6a1c2b3d4e04', actionId: 'yes' })

    await page.goBack()
    await page.getByText('Release watcher').first().click()
    await page.getByText('Only the start is shown here').waitFor()
    await shot('notices-permission-cut')
    await page.getByRole('button', { name: 'Show more' }).click()
    await page.getByRole('button', { name: 'Show less' }).waitFor()
    await shot('notices-permission-open')
    expect(await page.getByRole('button', { name: 'Deny' }).isEnabled()).toBe(true)
    expect(await page.getByText('only at the computer').count()).toBe(0)
    await page.getByRole('button', { name: 'Allow' }).click()
    await expect
      .poll(() => pressed.filter((call) => call[0] === 'act').at(-1)?.[1])
      .toMatchObject({ itemId: '0e0b5a54-7a51-4f43-9d0e-6a1c2b3d4e05', actionId: 'allow' })
  }, 600_000)
})
