import { it, expect, describe, afterEach } from 'vitest'

import { mondayOf, shiftDate, weekTitle } from '@shared/tracker-days'
import { dateOfDay, todayNumber } from '@shared/tracker-repeat'

import type { InventoryMessage } from '@agentic-workstation/remote-protocol/agent-messages'
import type {
  CalendarWire,
  TrackerCardWire,
  TrackerBoardWire,
  TrackerTasksWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import { settle, bridgeSetup, stopBridges } from '../__fixtures__/fake-bridge'
import { RECENT_PATH, PROJECT_PATH } from '../__fixtures__/fake-ide'
import {
  HOUR,
  cardOf,
  fileOf,
  FRIDAY,
  boardOf,
  eventOf,
  commentOf,
  fakePlanning,
} from '../__fixtures__/fake-planning'
import { COMMENTS_ON_PHONE, THUMBNAILS_BUDGET } from './comments-wire'
import { sizeOf } from './fit'
import { projectKey } from './project-keys'
import { READ_BUDGET } from './reads-fit'

afterEach(stopBridges)

const KEY = projectKey(PROJECT_PATH)

const RECENT = projectKey(RECENT_PATH)

const WEEK = { from: FRIDAY, to: FRIDAY + 7 * 24 * HOUR }

const planningSetup = () => {
  const setup = bridgeSetup()
  const planning = fakePlanning()

  setup.ide.ports.planning = { sources: planning.sources }

  return { ...setup, planning }
}

const dataOf = <T>(outcome: unknown): T => (outcome as { data: T }).data

describe('календарь с телефона (ADR 0232)', () => {
  it('встречи периода с накладкой и видимые источники - без адреса страницы и указаний ИИ', async () => {
    const { command, planning } = planningSetup()

    planning.events.push(
      eventOf({ key: 'standup', joinUrl: 'https://meet.example/a' }),
      eventOf({ key: 'review', start: FRIDAY + 9.5 * HOUR, end: FRIDAY + 11 * HOUR }),
      eventOf({ key: 'later', start: FRIDAY + 30 * 24 * HOUR, end: FRIDAY + 31 * 24 * HOUR }),
    )
    planning.state.seenOverlaps = ['nothing']

    const calendar = dataOf<CalendarWire>(await command('calendar.events', WEEK))

    expect(calendar.meetings.map((meeting) => meeting.key)).toEqual(['standup', 'review'])
    expect(calendar.meetings[0]).toMatchObject({
      joinUrl: 'https://meet.example/a',
      organizer: { name: 'Devika', email: 'devika@x.io' },
    })
    expect(calendar.overlaps).toEqual([
      expect.objectContaining({ a: 'standup', b: 'review', seen: false }),
    ])
    expect(calendar.sources.map((source) => [source.id, source.color, source.phase])).toEqual([
      ['work', 2, 'idle'],
    ])
    expect(calendar).toMatchObject({ clock: '24h', workDays: [1, 2, 3, 4, 5], cut: false })
    expect(JSON.stringify(calendar)).not.toContain('secret-page')
    expect(JSON.stringify(calendar)).not.toContain('Open the week view')
    // Открыть календарь на телефоне - как открыть вид окна: давние прямые источники освежаются.
    expect(planning.calls).toEqual(['viewed'])
  })

  it('перечитывание по новой версии вид заново не открывает: неудачный синк не идёт по кругу', async () => {
    const { command, planning } = planningSetup()

    await command('calendar.events', WEEK)
    await command('calendar.events', WEEK)
    await command('calendar.events', { from: WEEK.to, to: WEEK.to + 7 * 24 * HOUR })

    expect(planning.calls).toEqual(['viewed'])
  })

  it('не влез в кадр: сначала гости, потом поздние встречи - и cut', async () => {
    const { command, planning } = planningSetup()
    const guests = Array.from({ length: 50 }, (_, index) => ({
      name: `Guest ${index} ${'x'.repeat(60)}`,
      email: `guest${index}@example.com`,
      url: null,
    }))

    for (let index = 0; index < 200; index += 1) {
      planning.events.push(
        eventOf({
          key: `m${String(index).padStart(3, '0')}`,
          title: `Meeting ${index} ${'y'.repeat(2000)}`,
          start: FRIDAY + index * HOUR,
          end: FRIDAY + index * HOUR + HOUR / 2,
          attendees: guests,
        }),
      )
    }

    const calendar = dataOf<CalendarWire>(await command('calendar.events', WEEK))

    expect(calendar.cut).toBe(true)
    expect(calendar.meetings.every((meeting) => meeting.attendees.length === 0)).toBe(true)
    expect(calendar.meetings[0]?.key).toBe('m000')
    expect(calendar.meetings.length).toBeLessThan(168)
  })

  it('Sync - как кнопка в шапке вида; без календаря в IDE - отказ, а не пустота', async () => {
    const { command, planning, ide } = planningSetup()

    expect(await command('calendar.sync', {})).toEqual(expect.objectContaining({ ok: true }))
    expect(planning.calls).toEqual(['sync'])

    ide.ports.planning = { sources: null }

    expect(await command('calendar.events', WEEK)).toMatchObject({
      ok: false,
      code: 'refused',
      detail: 'notSupported',
    })
  })
})

describe('трекер с телефона (ADR 0232)', () => {
  it('доска проекта сводкой: кого ждёт номерами, прогон, повтор; пути проекта нет', async () => {
    const { command, planning } = planningSetup()

    planning.boards.set(
      PROJECT_PATH,
      boardOf(PROJECT_PATH, [
        cardOf({ id: 'a', number: 7, title: 'Ship it', done: true }),
        cardOf({
          id: 'b',
          number: 8,
          blocked: true,
          blockers: [
            { id: 'a', number: 7, title: 'Ship it', done: true, queueId: null },
            { id: 'c', number: null, title: 'Fix', done: false, queueId: 'q' },
          ],
          obstacles: [
            { id: 'o1', text: 'Reply from Kory', done: false },
            { id: 'o2', text: 'Access', done: true },
          ],
          run: { queueId: 'q', itemId: 'i', state: 'running', sentAt: 1 },
          repeat: { every: 1, unit: 'week', weekdays: [5], start: '2026-12-18', fromDone: false },
          description: `Logs in ${PROJECT_PATH}/logs`,
        }),
      ]),
    )

    const board = dataOf<TrackerBoardWire>(await command('tracker.board', { projectKey: KEY }))
    const cards = board.projects[0]?.flows[0]?.groups[0]?.cards ?? []

    expect(cards.map((card) => [card.id, card.number, card.done])).toEqual([
      ['a', 7, true],
      ['b', 8, false],
    ])
    expect(cards[1]).toMatchObject({
      blocked: true,
      waits: [null],
      obstacles: ['Reply from Kory'],
      run: 'running',
      repeat: true,
    })
    expect(JSON.stringify(board)).not.toContain('/Users/')
  })

  it('у проекта нет доски - пусто; чужой ключ - notFound', async () => {
    const { command } = planningSetup()

    expect(dataOf(await command('tracker.board', { projectKey: RECENT }))).toEqual({
      projects: [],
      clock: '24h',
    })
    expect(await command('tracker.board', { projectKey: `p-${'Z'.repeat(22)}` })).toMatchObject({
      ok: false,
      code: 'notFound',
    })
  })

  it('номера карточек для ссылок в разговоре (ADR 0313): без заголовков; доски нет - пусто', async () => {
    const { command, planning } = planningSetup()
    const cards = [cardOf({ id: 'a', number: 702 }), cardOf({ id: 'b', number: null })]

    planning.boards.set(PROJECT_PATH, boardOf(PROJECT_PATH, cards))

    expect(dataOf(await command('tracker.numbers', { projectKey: KEY }))).toEqual({
      cards: [{ number: 702, id: 'a' }],
    })
    expect(dataOf(await command('tracker.numbers', { projectKey: RECENT }))).toEqual({ cards: [] })
  })

  it('доска не влезла: уходят сделанные - сначала из потоков без сегодняшней колонки', async () => {
    const { command, planning } = planningSetup()
    const today = dateOfDay(todayNumber(Date.now()))
    const many = (prefix: string) =>
      Array.from({ length: 400 }, (_, index) =>
        cardOf({ id: `${prefix}${index}`, title: `${prefix} ${'z'.repeat(300)}`, done: true }),
      )
    const board = boardOf(
      PROJECT_PATH,
      [...many('now'), cardOf({ id: 'open', title: 'Open' })],
      today,
    )
    const past = shiftDate(today, -7)

    board.lists[0]?.groups.unshift(...boardOf(PROJECT_PATH, many('old'), past).lists[0]!.groups)
    planning.boards.set(PROJECT_PATH, board)

    const wire = dataOf<TrackerBoardWire>(await command('tracker.board', { projectKey: KEY }))
    const [old, current] = wire.projects[0]?.flows ?? []
    const dayIn = (flow: typeof old, day: string) => flow?.groups.find((one) => one.day === day)

    expect(dayIn(old, past)).toMatchObject({ cards: [], hiddenDone: 400 })
    expect(dayIn(current, today)?.cards.some((card) => card.id === 'open')).toBe(true)
  })

  it('недельный лист: неделя - потоком из семи дней, пустые впереди есть, без срока - своим', async () => {
    const { command, planning } = planningSetup()
    const today = dateOfDay(todayNumber(Date.now()))
    const board = boardOf(PROJECT_PATH, [cardOf({ id: 'now' })], today)

    board.lists[0]?.groups.push({
      ...boardOf(PROJECT_PATH, [cardOf({ id: 'someday' })]).lists[0]!.groups[0]!,
      id: 'tp-1_none',
      title: 'No date',
      isDay: true,
    })
    planning.boards.set(PROJECT_PATH, board)

    const wire = dataOf<TrackerBoardWire>(await command('tracker.board', { projectKey: KEY }))
    const flows = wire.projects[0]?.flows ?? []

    expect(flows).toHaveLength(5)
    expect(flows.slice(0, 4).map((flow) => flow.groups.length)).toEqual([7, 7, 7, 7])
    expect(flows[0]?.title).toBe(weekTitle(mondayOf(today)))
    expect(flows[0]?.groups.find((one) => one.day === today)?.cards[0]?.id).toBe('now')
    expect(flows[4]).toMatchObject({ title: 'No date', groups: [{ id: 'tp-1_none', day: null }] })
  })

  it('карточка целиком: место, описание, связи, сценарий по имени; нет - notFound', async () => {
    const { command, planning } = planningSetup()

    planning.boards.set(
      PROJECT_PATH,
      boardOf(PROJECT_PATH, [
        cardOf({
          id: 'card-1',
          number: 12,
          description: '## Steps\n1. Run',
          unblocks: [{ id: 'x', number: 13, title: 'Next', done: false }],
          scenario: { scenarioId: 'nope', scope: 'project', provider: null, inputs: {} },
        }),
      ]),
    )

    const card = dataOf<TrackerCardWire>(
      await command('tracker.card', { projectKey: KEY, cardId: 'card-1' }),
    )

    expect(card).toMatchObject({
      number: 12,
      place: { project: 'Main', flow: '', group: 'Friday' },
      description: '## Steps\n1. Run',
      unblocks: [{ id: 'x', number: 13, title: 'Next', done: false }],
      scenario: { name: null },
      rule: null,
    })
    expect(await command('tracker.card', { projectKey: KEY, cardId: 'gone' })).toMatchObject({
      ok: false,
      code: 'notFound',
    })
  })

  it('задачи всех досок: открытые, в работе первыми, по сроку; клон той же доски - один раз', async () => {
    const { command, planning } = planningSetup()
    const shared = boardOf(PROJECT_PATH, [
      cardOf({ id: 'late', due: { date: '2026-12-25', time: null } }),
      cardOf({ id: 'none' }),
      cardOf({ id: 'timed', due: { date: '2026-12-18', time: '09:00' } }),
      cardOf({ id: 'day', due: { date: '2026-12-18', time: null } }),
      cardOf({ id: 'doing', doing: true }),
      cardOf({ id: 'closed', done: true }),
    ])

    planning.boards.set(PROJECT_PATH, shared)
    planning.boards.set(RECENT_PATH, { ...shared, projectPath: RECENT_PATH })

    const { tasks, cut } = dataOf<TrackerTasksWire>(await command('tracker.tasks', {}))

    expect(tasks.map((task) => task.id)).toEqual(['doing', 'day', 'timed', 'late', 'none'])
    expect(tasks.every((task) => task.projectKey === KEY)).toBe(true)
    expect(tasks[0]?.place).toEqual({ project: 'Main', flow: '', group: 'Friday' })
    expect(cut).toBe(false)
  })
  it('сделанная с открытым пунктом - в списке; пункт на сегодня поднимает карточку вперёд', async () => {
    const { command, planning } = planningSetup()
    const today = { date: '2026-12-18', time: null }

    planning.boards.set(
      PROJECT_PATH,
      boardOf(PROJECT_PATH, [
        cardOf({ id: 'own', due: { date: '2026-12-19', time: null } }),
        cardOf({
          id: 'later',
          due: { date: '2027-01-10', time: null },
          checks: { open: 1, next: today },
        }),
        cardOf({ id: 'closed', done: true, checks: { open: 2, next: today } }),
        cardOf({ id: 'finished', done: true }),
      ]),
    )

    const { tasks } = dataOf<TrackerTasksWire>(await command('tracker.tasks', {}))

    expect(tasks.map((task) => task.id)).toEqual(['later', 'closed', 'own'])
    expect(tasks[1]).toMatchObject({ done: true, checks: { open: 2, next: today } })
  })
})

describe('лог карточки с телефона (ADR 0236)', () => {
  const cardWith = (planning: ReturnType<typeof fakePlanning>) =>
    planning.boards.set(PROJECT_PATH, boardOf(PROJECT_PATH, [cardOf({ id: 'card-1' })]))

  const readCard = async (command: ReturnType<typeof planningSetup>['command']) =>
    dataOf<TrackerCardWire>(await command('tracker.card', { projectKey: KEY, cardId: 'card-1' }))

  it('комментарии по времени, автор, правка, файлы; миниатюра - только у картинки, что здесь', async () => {
    const { command, planning } = planningSetup()

    cardWith(planning)
    planning.comments.set('card-1', [
      commentOf({
        id: 'c1',
        cardId: 'card-1',
        text: '**Found** it',
        files: [fileOf({ id: 'shot' }), fileOf({ id: 'far', state: 'cloud' })],
      }),
      commentOf({
        id: 'c2',
        cardId: 'card-1',
        author: { kind: 'ai', provider: 'codex' },
        createdAt: FRIDAY + HOUR,
        editedAt: FRIDAY + 2 * HOUR,
        files: [fileOf({ id: 'log', name: 'trace.log', type: 'text/plain', size: 900 })],
      }),
    ])
    planning.thumbnails.set('shot', 'data:image/jpeg;base64,AAAA')

    const card = await readCard(command)

    expect(card.earlierComments).toBe(0)
    expect(card.comments?.map((one) => [one.id, one.author, one.editedAt])).toEqual([
      ['c1', 'person', null],
      ['c2', 'codex', FRIDAY + 2 * HOUR],
    ])
    expect(card.comments?.[0]?.files).toEqual([
      {
        id: 'shot',
        name: 'shot.png',
        size: 2048,
        picture: true,
        thumbnail: 'data:image/jpeg;base64,AAAA',
      },
      { id: 'far', name: 'far.png', size: 2048, picture: true, thumbnail: null },
    ])
    expect(card.comments?.[1]?.files[0]).toMatchObject({ picture: false, thumbnail: null })
    expect(planning.calls.filter((call) => call.startsWith('thumbnail'))).toEqual([
      'thumbnail shot',
      'thumbnail far',
    ])
  })

  it('пункты лога: статус, срок проверки, решение и откуда агент', async () => {
    const { command, planning } = planningSetup()

    cardWith(planning)
    planning.comments.set('card-1', [
      commentOf({
        id: 'ask',
        cardId: 'card-1',
        author: {
          kind: 'ai',
          provider: 'claude',
          via: { kind: 'task', id: 'task-1', title: 'Daily summary' },
        },
        status: 'open',
        due: { date: '2026-12-18', time: '15:00' },
      }),
      commentOf({
        id: 'got',
        cardId: 'card-1',
        status: 'resolved',
        resolution: { by: { kind: 'person' }, at: FRIDAY + HOUR, text: '> Yes, ship it' },
      }),
    ])

    const card = await readCard(command)

    expect(card.comments?.[0]).toMatchObject({
      author: 'claude',
      via: 'Daily summary',
      status: 'open',
      due: { date: '2026-12-18', time: '15:00' },
      resolution: null,
    })
    expect(card.comments?.[1]).toMatchObject({
      status: 'resolved',
      resolution: { author: 'person', via: null, at: FRIDAY + HOUR, text: '> Yes, ship it' },
    })
  })

  it('длинный лог - последние, старшие счётом в earlierComments', async () => {
    const { command, planning } = planningSetup()

    cardWith(planning)
    planning.comments.set(
      'card-1',
      Array.from({ length: COMMENTS_ON_PHONE + 5 }, (_, index) =>
        commentOf({ id: `c${index}`, cardId: 'card-1', createdAt: FRIDAY + index }),
      ),
    )

    const card = await readCard(command)

    expect(card.earlierComments).toBe(5)
    expect(card.comments?.length).toBe(COMMENTS_ON_PHONE)
    expect(card.comments?.[0]?.id).toBe('c5')
    expect(card.comments?.at(-1)?.id).toBe(`c${COMMENTS_ON_PHONE + 4}`)
  })

  it('миниатюры не влезли - свежие целиком, старые плашкой; кадр не переполнен', async () => {
    const { command, planning } = planningSetup()
    const big = `data:image/jpeg;base64,${'Q'.repeat(40_000)}`

    cardWith(planning)
    planning.comments.set(
      'card-1',
      Array.from({ length: 8 }, (_, index) =>
        commentOf({ id: `c${index}`, cardId: 'card-1', files: [fileOf({ id: `p${index}` })] }),
      ),
    )
    for (let index = 0; index < 8; index += 1) planning.thumbnails.set(`p${index}`, big)

    const card = await readCard(command)
    const thumbs = card.comments?.map((one) => one.files[0]?.thumbnail ?? null) ?? []
    const shown = Math.floor(THUMBNAILS_BUDGET / big.length)

    expect(thumbs.filter((one) => one !== null)).toHaveLength(shown)
    expect(thumbs.slice(-shown).every((one) => one === big)).toBe(true)
    expect(thumbs.slice(0, -shown).every((one) => one === null)).toBe(true)
    expect(sizeOf(card)).toBeLessThanOrEqual(READ_BUDGET)
  })
})

describe('версии календаря и трекера в списке машины', () => {
  it('есть, когда они поднялись; перемена - новый список телефону', async () => {
    const { bridge, say, next, sentTo, planning, ide } = planningSetup()

    say({ k: 'inventory' })

    const first = await next('inventory')

    expect(first.planning).toEqual({ calendar: 1, tracker: 1 })

    planning.revisions.tracker = 5
    bridge.planningChanged()
    await settle(400)

    const inventories = sentTo().filter(
      (message): message is InventoryMessage => message.k === 'inventory',
    )

    expect(inventories.at(-1)?.planning).toEqual({ calendar: 1, tracker: 5 })

    ide.ports.planning = { sources: null }
    bridge.planningChanged()
    await settle(400)

    expect(
      sentTo()
        .filter((message): message is InventoryMessage => message.k === 'inventory')
        .at(-1)?.planning,
    ).toBeUndefined()
  })
})
