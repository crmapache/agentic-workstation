import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import type { Page, Browser } from 'playwright-core'
import { chromium } from 'playwright-core'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import { fakeDesk } from '../../desktop/src/main/remote/__fixtures__/fake-desk'
import { QUEUE, itemOf, PROJECT_PATH } from '../../desktop/src/main/remote/__fixtures__/fake-ide'
import {
  cardOf,
  boardOf,
  eventOf,
  commentOf,
  fakePlanning,
} from '../../desktop/src/main/remote/__fixtures__/fake-planning'
import type { Harness } from './ide-harness'
import { startHarness } from './ide-harness'
import { SHOTS, IPHONE, shotOf, VIEWPORT } from './phone-page'

/**
 * Календарь и трекер на телефоне насквозь (ADR 0232): вкладки внизу, сетка дня с накладкой,
 * карточка встречи с Join, задачи всех досок по срокам, доска проекта, карточка целиком и её
 * отправка в очередь - через настоящий релей и мост IDE с подделкой календаря и трекера. Встречи и
 * сроки - от сегодняшнего дня прогона: экраны открываются на сегодня.
 */

const DIST = join(import.meta.dirname, '..', 'dist')

let ide: Harness

const planning = fakePlanning()

let browser: Browser

let page: Page

const pad = (part: number) => String(part).padStart(2, '0')

const dayOf = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

const today = new Date()

/** Сегодня в hh:mm по часам прогона. */
const at = (hours: number, minutes = 0) =>
  new Date(today.getFullYear(), today.getMonth(), today.getDate(), hours, minutes).getTime()

beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true })
  ide = await startHarness({ staticDir: DIST })

  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)

  planning.events.push(
    eventOf({
      key: 'standup',
      title: 'Platform standup',
      start: at(10),
      end: at(11),
      joinUrl: 'https://meet.example/standup',
    }),
    eventOf({ key: 'review', title: 'Incident review', start: at(10, 30), end: at(11, 15) }),
  )
  planning.boards.set(
    PROJECT_PATH,
    boardOf(PROJECT_PATH, [
      cardOf({
        id: 'c-timesheet',
        number: 412,
        title: 'Send the timesheet',
        due: { date: dayOf(today), time: null },
        priority: 1,
        description: 'Copy the **Huron** hours into the Improving timesheet.',
        blockers: [
          { id: 'c-hours', number: 411, title: 'Enter the hours', done: false, queueId: null },
        ],
        obstacles: [
          { id: 'o-bill', text: 'A reply from Bill about the project code', done: false },
          { id: 'o-login', text: 'Access to the timesheet site', done: true },
        ],
        blocked: true,
      }),
      cardOf({
        id: 'c-hours',
        number: 411,
        title: 'Enter the hours',
        due: { date: dayOf(yesterday), time: null },
        unblocks: [{ id: 'c-timesheet', number: 412, title: 'Send the timesheet', done: false }],
        description: Array.from({ length: 8 }, (_, line) => `Step ${line + 1}`).join('\n\n'),
        comments: 2,
      }),
      cardOf({ id: 'c-done', number: 410, title: 'Ask Bill for the code', done: true }),
      cardOf({
        id: 'c-tidy',
        number: 413,
        title: 'Tidy the scripts',
        scenario: { scenarioId: 'tidy', scope: 'project', provider: null, inputs: {} },
        subtasks: [
          { id: 's-draft', text: 'Draft the plan', done: true, due: null, waits: '' },
          { id: 's-list', text: 'List the scripts nobody runs', done: false, due: null, waits: '' },
          {
            id: 's-merge',
            text: 'Merge',
            done: false,
            due: { date: dayOf(today), time: null },
            waits: 'review from Kory',
          },
        ],
      }),
    ]),
  )
  planning.outcomes.send = {
    ok: true,
    board: boardOf(PROJECT_PATH, []),
    queueId: QUEUE.id,
    sent: ['c-tidy'],
    placeholders: [],
  }
  planning.comments.set('c-hours', [
    commentOf({ id: 'm-old', cardId: 'c-hours', text: 'Older note', createdAt: at(8) }),
    commentOf({ id: 'm-new', cardId: 'c-hours', text: 'Newest note', createdAt: at(9) }),
  ])
  ide.ide.ports.planning = { sources: planning.sources }
  // Со столом (ADR 0259) у карточки есть действия: без него телефон доску только читает.
  ide.ide.ports.desk = fakeDesk()
  browser = await chromium.launch({ headless: true })

  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: IPHONE,
  })

  page = await context.newPage()
  page.setDefaultTimeout(10_000)
})

afterAll(async () => {
  await browser?.close()
  await ide?.close()
})

describe('календарь и трекер на телефоне', () => {
  it('вкладки, день по часам, встреча, задачи по срокам, доска и карточка', async () => {
    const shot = shotOf(page)

    await page.goto(ide.pairingUrl())
    await page.getByRole('button', { name: 'Pair' }).click()
    await ide.approve()
    await page.getByRole('button', { name: /secret-client/ }).waitFor()

    // Вкладки внизу: у Tasks - сколько на сегодня и просрочено (две задачи).
    await expect.poll(() => page.getByRole('button', { name: 'Tasks, 2 due' }).count()).toBe(1)
    await shot('planning-tabs')

    await page.getByRole('button', { name: 'Calendar' }).click()

    const hours = page.getByRole('list', { name: 'Meetings by the hour' })
    const standup = hours.getByRole('listitem', { name: /^Platform standup/ })

    await standup.waitFor()
    await expect.poll(() => standup.getAttribute('aria-label')).toContain('overlaps another call')
    await shot('planning-calendar')

    await standup.click()
    await page.getByRole('list', { name: 'About the meeting' }).waitFor()
    await expect.poll(() => page.getByText('Incident review').count()).toBe(1)
    await expect.poll(() => page.getByRole('button', { name: 'Join' }).count()).toBe(1)
    await shot('planning-event')
    await page.getByRole('button', { name: 'Back' }).click()

    await page.getByRole('button', { name: /^Tasks/ }).click()
    await page.getByRole('heading', { name: /Overdue/ }).waitFor()
    await expect.poll(() => page.getByRole('heading', { name: /Today/ }).count()).toBe(1)
    await expect
      .poll(() => page.getByText('Waits #411, A reply from Bill about the project code').count())
      .toBe(1)
    await shot('planning-tasks')

    await page.getByRole('button', { name: /Send the timesheet/ }).click()
    await page.getByRole('list', { name: 'About the task' }).waitFor()
    await expect
      .poll(() => page.getByRole('heading', { name: 'Send the timesheet' }).count())
      .toBe(1)
    await expect.poll(() => page.locator('strong', { hasText: 'Huron' }).count()).toBe(1)

    // Чего ждёт (ADR 0274): задача открывается, обстоятельства только читаются.
    const waits = page.getByRole('list', { name: 'Waits for' })

    await expect.poll(() => waits.getByRole('listitem').count()).toBe(3)
    await expect.poll(() => page.getByText('1 of 3 done').count()).toBe(1)
    await shot('planning-waits')
    await waits.getByRole('button').click()
    await page.getByRole('heading', { name: 'Enter the hours' }).waitFor()

    // Свежий комментарий - первым, а длинное описание над ним свёрнуто (ADR 0268).
    await expect
      .poll(() => page.getByText(/^(Older|Newest) note$/).allInnerTexts())
      .toEqual(['Newest note', 'Older note'])
    // Сделанная запись лога читается, как обычная: зачёркнуты только сделанные подзадачи и карточка.
    // Черту рисует и предок, а не только сам текст.
    expect(
      await page.getByText('Newest note').evaluate((note) => {
        for (let at: Element | null = note; at; at = at.parentElement)
          if (getComputedStyle(at).textDecorationLine.includes('line-through')) return at.className

        return null
      }),
    ).toBeNull()
    await expect.poll(() => page.getByRole('button', { name: 'Show more' }).count()).toBe(1)
    await shot('planning-card')

    // Вкладки - только у верхних экранов: из карточки назад к задачам.
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('button', { name: 'Projects' }).click()
    await page.getByRole('button', { name: /secret-client/ }).click()
    await page.getByRole('button', { name: 'Tracker' }).click()
    await page.getByRole('heading', { name: /Friday/ }).waitFor()
    await expect.poll(() => page.getByRole('button', { name: '1 done' }).count()).toBe(1)
    await shot('planning-board')

    // Подзадачи (ADR 0296): отметка видна сразу, не дожидаясь доски; закрыть с неотмеченными - вопрос.
    await page.getByRole('button', { name: /Tidy the scripts/ }).click()

    const steps = page.getByRole('list', { name: 'Subtasks' })

    await steps.getByRole('checkbox', { name: /Merge/ }).waitFor()
    await shot('planning-subtasks')
    await steps.getByRole('checkbox', { name: /List the scripts/ }).click()
    await expect
      .poll(() =>
        steps.getByRole('checkbox', { name: /List the scripts/ }).getAttribute('aria-checked'),
      )
      .toBe('true')
    await page.getByPlaceholder('Add a subtask').fill('Tell Kory')
    await page.getByRole('button', { name: 'Add a subtask' }).click()
    planning.outcomes.apply = { ok: false, code: 'openSubtasks' }
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Close with all done' }).click()
    await expect
      .poll(() => planning.ops)
      .toEqual([
        { kind: 'subtask.update', id: 's-list', fields: { done: true } },
        { kind: 'subtask.create', cardId: 'c-tidy', items: [{ text: 'Tell Kory' }] },
        { kind: 'card.update', id: 'c-tidy', fields: { done: true } },
        { kind: 'card.update', id: 'c-tidy', fields: { done: true }, finish: true },
      ])
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Back' }).click()

    // Ушло в очередь - сразу её экран, без уведомления поверх (ADR 0269).
    await page.getByRole('button', { name: /Tidy the scripts/ }).click()
    await page.getByRole('button', { name: 'Send to queue' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Send', exact: true }).click()
    await page.getByRole('heading', { name: QUEUE.name }).waitFor()
    await shot('planning-sent')
    expect(await page.getByRole('status').filter({ hasText: /queue/i }).count()).toBe(0)
  }, 120_000)

  it('недельный лист (ADR 0289): открыт на этой неделе и сегодняшнем дне, недели - полосой', async () => {
    const board = boardOf(
      PROJECT_PATH,
      [cardOf({ id: 'w-now', number: 420, title: 'Call the bank' })],
      dayOf(today),
    )
    const lastWeek = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7)
    const past = boardOf(
      PROJECT_PATH,
      [cardOf({ id: 'w-old', number: 419, title: 'Old errand' })],
      dayOf(lastWeek),
    )

    board.lists[0]?.groups.unshift(...(past.lists[0]?.groups ?? []))
    planning.boards.set(PROJECT_PATH, board)
    planning.revisions.tracker += 1
    // Из очереди, где кончилась проверка выше, - обратно на доску; страница перечитывает новую.
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByRole('heading', { name: /Friday/ }).waitFor()
    await page.reload()
    await page.getByRole('heading', { name: /^Today · / }).waitFor()

    // Прошлая неделя с несделанным, эта и три вперёд; у недели всегда семь дней.
    const weeks = page.getByRole('group', { name: 'Weeks' })

    await expect.poll(() => weeks.getByRole('button').count()).toBe(5)
    await page.getByRole('button', { name: /Call the bank/ }).waitFor()
    await shotOf(page)('tracker-week')
    await weeks.getByRole('button').first().click()
    await page.getByRole('button', { name: /Old errand/ }).waitFor()
  }, 60_000)

  it('номер карточки в разговоре (ADR 0313) открывает её; пул-реквест и чужой номер - текст', async () => {
    planning.boards.set(
      PROJECT_PATH,
      boardOf(PROJECT_PATH, [
        cardOf({ id: 'n-bank', number: 420, title: 'Call the bank' }),
        cardOf({ id: 'n-other', number: 77, title: 'Not that one' }),
      ]),
    )
    planning.revisions.tracker += 1
    await page.goto(ide.pageUrl)
    await page.getByRole('button', { name: /secret-client/ }).click()
    await page.getByRole('button', { name: /Fix the login bug/ }).click()
    await page.getByText('Hi! How can I help?').waitFor()
    ide.push(itemOf('a-card', 'Осталась **#420**, влит PR #77, а #999 не с этой доски.'))

    await page.getByText(/не с этой доски/).waitFor()
    // Номера с доски едут отдельной командой: ссылка встаёт, когда они приехали.
    await expect.poll(() => page.getByRole('link').allInnerTexts()).toEqual(['#420'])
    await shotOf(page)('chat-card-link')
    await page.getByRole('link', { name: '#420' }).click()
    await page.getByRole('heading', { name: 'Call the bank' }).waitFor()
    await page.getByRole('button', { name: 'Back' }).click()
    await page.getByText(/не с этой доски/).waitFor()
  }, 60_000)
})
