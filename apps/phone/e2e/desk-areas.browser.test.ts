import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import type { Page, Browser } from 'playwright-core'
import { chromium } from 'playwright-core'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import { loginDraft } from '../../desktop/src/main/secrets/secret-test-kit'
import { fakeDesk } from '../../desktop/src/main/remote/__fixtures__/fake-desk'
import { PROJECT_PATH } from '../../desktop/src/main/remote/__fixtures__/fake-ide'
import {
  buttonOf,
  noticeOf,
  fakeInbox,
} from '../../desktop/src/main/remote/__fixtures__/fake-inbox'
import {
  cardOf,
  boardOf,
  fakePlanning,
} from '../../desktop/src/main/remote/__fixtures__/fake-planning'
import { taskOf, fakeTasks, taskRunOf } from '../../desktop/src/main/remote/__fixtures__/fake-tasks'
import { fakeVault } from '../../desktop/src/main/remote/__fixtures__/fake-vault'
import type { GitSources } from '../../desktop/src/main/remote/bridge/desk-ports'
import type { Harness } from './ide-harness'
import { startHarness } from './ide-harness'
import { SHOTS, IPHONE, shotOf, VIEWPORT } from './phone-page'

/**
 * Второй набор команд телефона насквозь (ADR 0259-0261): задания и прогон, Vault, изменения и
 * Commit and push, правка карточки трекера, источники календаря, ответ на вопрос задания и
 * напоминание себе - через настоящий релей и мост IDE с подделками сервисов.
 */

const DIST = join(import.meta.dirname, '..', 'dist')

let ide: Harness

let browser: Browser

let page: Page

const tasks = fakeTasks()

const planning = fakePlanning()

const inbox = fakeInbox()

const committed: string[] = []

const textFile = (text: string) => ({
  kind: 'text' as const,
  text,
  version: { mtimeMs: 1, size: text.length },
  bom: false,
  readOnly: false,
  outside: false,
  realPath: null,
  hash: 'h',
})

const git = {
  changes: () =>
    Promise.resolve({
      kind: 'listed' as const,
      files: [{ path: 'src/app.ts', kind: 'modified' as const, origin: null }],
      truncated: false,
    }),
  lineStats: () => Promise.resolve({ added: 2, deleted: 1, files: 1, partial: false }),
  head: () => Promise.resolve({ kind: 'branch' as const, name: 'main' }),
  pushInfo: () =>
    Promise.resolve({ branch: 'main', upstream: 'origin/main', remote: 'origin', ahead: 1 }),
  headFile: () => Promise.resolve({ kind: 'text' as const, text: 'one\ntwo\nthree\n', bom: false }),
  workingFile: () => Promise.resolve(textFile('one\n2\nthree\nfour\n')),
  commitPush: (rootPath: string) => {
    committed.push(rootPath)

    return Promise.resolve({
      outcome: 'pushed' as const,
      message: 'Fix the login',
      by: 'claude' as const,
      summary: 'main -> main',
    })
  },
} as unknown as GitSources

beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true })
  ide = await startHarness({ staticDir: DIST })

  const vault = await fakeVault()

  await vault.save(loginDraft({ title: 'Insurance portal', password: undefined }))
  tasks.state.tasks.push(taskOf())
  tasks.state.runs.push(taskRunOf({ id: 'run-1', taskId: 't1', taskName: 'Morning digest' }))
  planning.boards.set(
    PROJECT_PATH,
    boardOf(PROJECT_PATH, [cardOf({ id: 'c-call', number: 7, title: 'Call Anna' })]),
  )
  inbox.state.items.push(
    noticeOf({
      id: '0e0b5a54-7a51-4f43-9d0e-6a1c2b3d4e09',
      kind: 'question',
      tone: 'attention',
      title: 'Morning digest',
      source: 'Morning digest',
      requestId: 'req-1',
      origin: { kind: 'task', taskId: 't1', runId: 'run-1' },
      questions: [
        {
          question: 'Which day?',
          header: 'Day',
          multiSelect: false,
          options: [
            { label: 'Friday', description: '' },
            { label: 'Monday', description: '' },
          ],
        },
      ],
      actions: [buttonOf({ id: 'answer', kind: 'answer', primary: true })],
    }),
  )
  ide.ide.ports.desk = fakeDesk({ tasks: tasks.sources, vault: vault.sources, git })
  ide.ide.ports.planning = { sources: planning.sources }
  ide.ide.ports.inbox = { sources: inbox.sources, revision: 1 }
  ide.service.inboxChanged()
  ide.service.tasksChanged()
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

describe('стол IDE на телефоне: области', () => {
  it('задания, Vault, изменения, трекер, календарь, уведомления', async () => {
    const shot = shotOf(page)

    await page.goto(ide.pairingUrl())
    await page.getByRole('button', { name: 'Pair' }).click()
    await ide.approve()
    await page.getByRole('button', { name: /secret-client/ }).click()

    // Задания по расписанию: список, Run now, прогон с отчётом.
    await page.getByText('Scheduled tasks').click()
    await page.getByText('Morning digest').first().waitFor()
    await shot('areas-jobs')
    await page.getByRole('button', { name: 'Run now' }).first().click()
    await expect
      .poll(() => tasks.calls.find((call) => call[0] === 'runNow'))
      .toEqual(['runNow', 't1'])
    await page.getByText('All quiet today', { exact: false }).first().click()
    await page.getByRole('button', { name: 'Run again' }).waitFor()
    await shot('areas-job-run')
    await page.goBack()
    await page.goBack()

    // Vault: запись ждёт пароля - вписать.
    await page.getByText('Vault', { exact: true }).click()
    await page.getByText('Insurance portal').first().click()
    await page.getByLabel('Password').fill('n3w-Pa55')
    await shot('areas-vault-entry')
    await page.getByRole('button', { name: 'Save' }).click()
    await page.getByText('Saved').first().waitFor()
    await page.goBack()
    await page.goBack()

    // Изменения: файл, разница, Commit and push.
    await page.getByText('Changes', { exact: true }).click()
    await page.getByText('app.ts', { exact: true }).first().waitFor()
    await shot('areas-changes')
    await page.getByText('app.ts', { exact: true }).first().click()
    await page.getByText('four').first().waitFor()
    await shot('areas-diff')
    await page.goBack()
    await page.getByRole('button', { name: 'Commit and push' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Commit and push' }).click()
    await expect.poll(() => committed).toEqual([PROJECT_PATH])
    await page.getByText('Pushed').first().waitFor()
    await page.goBack()

    // Трекер: карточка - правка заголовка.
    await page.getByText('Tracker', { exact: true }).click()
    await page.getByText('Call Anna').first().click()
    await page.getByRole('button', { name: 'Edit' }).click()
    await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Call Anna back')
    await shot('areas-card-edit')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect
      .poll(() => planning.ops.at(-1))
      .toMatchObject({ kind: 'card.update', fields: { title: 'Call Anna back' } })

    // Уведомления: ответ на вопрос задания и новое напоминание.
    await page.goto(new URL(page.url()).origin)
    await page
      .getByRole('button', { name: /^Inbox|^Notifications/ })
      .first()
      .click()
    await page.getByText('Morning digest').first().click()
    await page.getByText('Which day?').first().waitFor()
    await page.getByText('Friday', { exact: true }).click()
    await shot('areas-question')
    await page.getByRole('button', { name: 'Send answer' }).click()
    await expect
      .poll(() => inbox.calls.find((call) => call[0] === 'act')?.[1])
      .toMatchObject({ actionId: 'answer', answers: { 'Which day?': 'Friday' } })

    // Календарь: источники.
    await page.goto(new URL(page.url()).origin)
    await page
      .getByRole('button', { name: /^Calendar/ })
      .first()
      .click()
    await page.getByRole('button', { name: 'Calendars', exact: true }).click()
    await page.getByText('Add calendar').first().waitFor()
    await shot('areas-calendars')
  }, 600_000)
})
