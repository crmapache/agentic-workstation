import { it, expect, describe } from 'vitest'

import type { TrackerTaskWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

import {
  HOUR,
  cardOf,
  fileOf,
  FRIDAY,
  boardOf,
  eventOf,
  commentOf,
  calendarStateOf,
} from '../__fixtures__/fake-planning'
import { fitCalendar, calendarWire, GUESTS_WHEN_TIGHT } from './calendar-wire'
import {
  fitCard,
  commentLog,
  withThumbnails,
  COMMENTS_ON_PHONE,
  COMMENT_TEXT_ON_PHONE,
} from './comments-wire'
import { sizeOf, PHONE_NOTE } from './fit'
import { cardWire, fitTasks, openTasks, cardSummary } from './tracker-wire'

const guests = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    name: `Guest number ${index}`,
    email: `guest${index}@example.com`,
    url: 'https://chat.example/guest',
  }))

describe('календарь в кадр', () => {
  it('гостей много - остаются первые, встречи все, cut нет; ссылка на чат гостя не едет', () => {
    const meetings = [0, 1, 2].map((index) => ({
      key: `m${index}`,
      sourceIds: ['work'],
      event: eventOf({ key: `m${index}`, start: FRIDAY + index * HOUR, attendees: guests(50) }),
    }))
    const wire = calendarWire({
      state: calendarStateOf(),
      meetings,
      overlaps: [],
      clock: '12h',
      from: 0,
      to: 1,
    })
    const budget = sizeOf(wire) - 100
    const fitted = fitCalendar(wire, budget)

    expect(fitted?.cut).toBe(false)
    expect(fitted?.meetings.map((meeting) => meeting.attendees.length)).toEqual([
      GUESTS_WHEN_TIGHT,
      GUESTS_WHEN_TIGHT,
      GUESTS_WHEN_TIGHT,
    ])
    expect(JSON.stringify(fitted)).not.toContain('chat.example')
  })
})

describe('задачи и карточка', () => {
  it('задачи не влезли - уходят с начала порядка, хвост отпадает, cut', () => {
    const tasks: TrackerTaskWire[] = Array.from({ length: 40 }, (_, index) => ({
      ...cardSummary(cardOf({ id: `t${index}`, title: 'x'.repeat(500) })),
      projectKey: `p-${'A'.repeat(22)}`,
      place: { project: 'Main', flow: 'Week', group: 'Fri' },
    }))
    const fitted = fitTasks(tasks, '12h', 5_000)

    expect(fitted.cut).toBe(true)
    expect(fitted.tasks.length).toBeGreaterThan(0)
    expect(fitted.tasks.map((task) => task.id)).toEqual(
      tasks.slice(0, fitted.tasks.length).map((task) => task.id),
    )
    expect(sizeOf(fitted)).toBeLessThanOrEqual(5_000)
  })

  it('сценарий карточки: нет - null, есть - имя, пропал с полок - имя null', () => {
    const place = { project: 'Main', flow: 'Week', group: 'Fri' }
    const card = cardOf({ id: 'c' })

    expect(cardWire(card, place, undefined, '12h').scenario).toBeNull()
    expect(cardWire(card, place, 'Fix bug', '12h').scenario).toEqual({ name: 'Fix bug' })
    expect(cardWire(card, place, null, '12h').scenario).toEqual({ name: null })
  })
})

describe('лог карточки в кадр (ADR 0236)', () => {
  const place = { project: 'Main', flow: 'Week', group: 'Fri' }
  const withLog = (count: number, text: string) => ({
    ...cardWire(cardOf({ id: 'c', description: 'Task' }), place, undefined, '12h'),
    ...commentLog(
      Array.from({ length: count }, (_, index) =>
        commentOf({ id: `m${index}`, cardId: 'c', text, files: [fileOf({ id: `f${index}` })] }),
      ),
    ),
  })

  it('автор - person или провайдер, длинный текст урезан с пометкой', () => {
    const { comments } = commentLog([
      commentOf({ id: 'a', cardId: 'c', text: 'x'.repeat(COMMENT_TEXT_ON_PHONE * 2) }),
      commentOf({ id: 'b', cardId: 'c', author: { kind: 'ai', provider: 'ai' } }),
    ])

    expect(comments?.map((one) => one.author)).toEqual(['person', 'ai'])
    expect(comments?.[0]?.text).toBe(`${'x'.repeat(COMMENT_TEXT_ON_PHONE)}${PHONE_NOTE}`)
  })

  it('лог не влез - уходят старые комментарии, описание целиком', () => {
    const wire = withLog(30, 'y'.repeat(1_000))
    const budget = sizeOf(wire) - 5_000
    const fitted = fitCard(wire, budget)

    expect(fitted?.description).toBe('Task')
    expect(fitted?.comments?.at(-1)?.id).toBe('m29')
    expect(fitted?.earlierComments).toBe(30 - (fitted?.comments?.length ?? 0))
    expect(fitted?.comments?.every((one) => one.text === 'y'.repeat(1_000))).toBe(true)
    expect(sizeOf(fitted)).toBeLessThanOrEqual(budget)
  })

  it('миниатюры - свежие первыми и целиком; первая не влезшая кончает набор', async () => {
    const card = withLog(4, 'z')
    const url = (id: string) => `data:image/jpeg;base64,${id.repeat(1_000)}`
    const asked: string[] = []
    const fitted = await withThumbnails(
      card,
      (fileId) => {
        asked.push(fileId)

        return Promise.resolve(fileId === 'f2' ? null : url(fileId))
      },
      sizeOf(card) + 10_000,
      2 * url('f3').length,
    )

    expect(fitted.comments?.map((one) => one.files[0]?.thumbnail ?? null)).toEqual([
      null,
      url('f1'),
      null,
      url('f3'),
    ])
    expect(asked).toEqual(['f3', 'f2', 'f1', 'f0'])
    expect(sizeOf(fitted)).toBeLessThanOrEqual(sizeOf(card) + 10_000)
  })
})

describe('пункты лога на телефон (ADR 0237)', () => {
  const place = { project: 'Main', flow: 'Week', group: 'Fri' }
  const cardWith = (comments: ReturnType<typeof commentOf>[]) => ({
    ...cardWire(cardOf({ id: 'c', description: 'Task' }), place, undefined, '12h'),
    ...commentLog(comments),
  })

  it('статус, срок, решение с автором и откуда он; длинное решение урезано с пометкой', () => {
    const via = { kind: 'task' as const, id: 't-1', title: 'Daily summary' }
    const { comments } = commentLog([
      commentOf({
        id: 'ask',
        cardId: 'c',
        author: { kind: 'ai', provider: 'claude', via },
        status: 'open',
        due: { date: '2026-12-19', time: '10:00' },
      }),
      commentOf({
        id: 'done',
        cardId: 'c',
        status: 'resolved',
        resolution: {
          by: { kind: 'ai', provider: 'codex', via: { kind: 'chat', id: 'x', title: 'Fix CI' } },
          at: FRIDAY + HOUR,
          text: 'r'.repeat(COMMENT_TEXT_ON_PHONE * 2),
        },
      }),
      commentOf({ id: 'note', cardId: 'c', author: { kind: 'ai', provider: 'kimi' } }),
    ])

    expect(comments?.[0]).toMatchObject({
      author: 'claude',
      via: 'Daily summary',
      status: 'open',
      due: { date: '2026-12-19', time: '10:00' },
      resolution: null,
    })
    expect(comments?.[1]).toMatchObject({
      author: 'person',
      via: null,
      status: 'resolved',
      due: null,
      resolution: {
        author: 'codex',
        via: 'Fix CI',
        at: FRIDAY + HOUR,
        text: `${'r'.repeat(COMMENT_TEXT_ON_PHONE)}${PHONE_NOTE}`,
      },
    })
    expect(comments?.[2]).toMatchObject({ author: 'kimi', via: null, status: null })
  })

  it('последние 50 - из записей лога: открытые пункты не уходят старшими, сколько бы их ни было', () => {
    const log = (count: number, open: number) =>
      Array.from({ length: count }, (_, index) =>
        commentOf({ id: `m${index}`, cardId: 'c', status: index < open ? 'open' : null }),
      )
    const few = commentLog(log(COMMENTS_ON_PHONE + 10, 3))

    expect(few.comments).toHaveLength(COMMENTS_ON_PHONE)
    expect(few.earlierComments).toBe(10)
    expect(few.comments?.slice(0, 4).map((one) => one.id)).toEqual(['m0', 'm1', 'm2', 'm13'])

    const many = commentLog(log(COMMENTS_ON_PHONE + 10, COMMENTS_ON_PHONE + 5))

    expect(many.comments).toHaveLength(COMMENTS_ON_PHONE + 5)
    expect(many.comments?.every((one) => one.status === 'open')).toBe(true)
    expect(many.earlierComments).toBe(5)
  })

  it('лог не влез в кадр - уходят старые записи, открытые пункты целиком остаются', () => {
    const wire = cardWith(
      Array.from({ length: 30 }, (_, index) =>
        commentOf({
          id: `m${index}`,
          cardId: 'c',
          text: 'y'.repeat(1_000),
          status: index % 5 === 0 ? 'open' : index % 5 === 1 ? 'resolved' : null,
        }),
      ),
    )
    const budget = sizeOf(wire) - 15_000
    const fitted = fitCard(wire, budget)
    const ids = fitted?.comments?.map((one) => one.id) ?? []

    expect(['m0', 'm5', 'm10', 'm15', 'm20', 'm25'].every((id) => ids.includes(id))).toBe(true)
    expect(ids.at(-1)).toBe('m29')
    expect(ids).not.toContain('m1')
    expect(fitted?.earlierComments).toBe(30 - ids.length)
    expect(fitted?.comments?.every((one) => one.text === 'y'.repeat(1_000))).toBe(true)
    expect(sizeOf(fitted)).toBeLessThanOrEqual(budget)
  })

  it('одни пункты не влезли и урезанными - уходят старые пункты, карточка всё равно едет', () => {
    const wire = cardWith(
      Array.from({ length: 40 }, (_, index) =>
        commentOf({ id: `m${index}`, cardId: 'c', text: 'x'.repeat(1_000), status: 'open' }),
      ),
    )
    const fitted = fitCard(wire, 4_000)

    expect(fitted?.description).toBe('Task')
    expect(fitted?.comments?.at(-1)?.id).toBe('m39')
    expect(fitted?.earlierComments).toBe(40 - (fitted?.comments?.length ?? 0))
    expect(sizeOf(fitted)).toBeLessThanOrEqual(4_000)
  })

  it('подзадачи (ADR 0296): сводка - счётом и днём карточки, чего ждут - когда держат они; карточка - целиком', () => {
    const wait = { id: 's2', text: 'Merge', done: false, due: null, waits: 'review from Kory' }
    const card = cardOf({
      id: 'steps',
      due: { date: '2026-12-31', time: null },
      day: { date: '2026-12-28', time: null },
      subtasks: [{ id: 's1', text: 'Send', done: true, due: null, waits: 'Bill' }, wait],
      blocked: true,
    })

    expect(cardSummary(card)).toMatchObject({
      due: { date: '2026-12-31', time: null },
      day: { date: '2026-12-28', time: null },
      steps: { done: 1, total: 2 },
      obstacles: ['review from Kory'],
    })
    expect(cardSummary(cardOf({ id: 'plain' }))).not.toHaveProperty('steps')
    expect(
      cardWire(card, { project: '', flow: '', group: '' }, undefined, '24h').subtasks,
    ).toHaveLength(2)
  })

  it('сводка карточки несёт открытые пункты; список задач - по сроку внимания и с сделанными', () => {
    const next = { date: '2026-12-18', time: null }
    const board = boardOf('/p', [
      cardOf({ id: 'own', due: { date: '2026-12-19', time: null } }),
      cardOf({ id: 'later', due: { date: '2026-12-25', time: null }, checks: { open: 2, next } }),
      cardOf({ id: 'closed', done: true, checks: { open: 1, next } }),
      cardOf({ id: 'quiet', done: true, checks: { open: 0, next: null } }),
      cardOf({ id: 'undated', done: true, checks: { open: 1, next: null } }),
    ])

    expect(cardSummary(cardOf({ id: 'a', checks: { open: 2, next } })).checks).toEqual({
      open: 2,
      next,
    })
    expect(openTasks([{ projectKey: 'p', board }]).map((task) => task.id)).toEqual([
      'later',
      'closed',
      'own',
      'undated',
    ])
  })

  it('список задач: внутри дня доступные выше заблокированных, даже со временем (ADR 0300)', () => {
    const on = (date: string, time: string | null = null) => ({
      due: { date, time },
      day: { date, time },
    })
    const board = boardOf('/p', [
      cardOf({ id: 'held', ...on('2026-12-28', '08:00'), blocked: true }),
      cardOf({ id: 'free', ...on('2026-12-28', '17:00') }),
      cardOf({ id: 'first', ...on('2026-12-28', '09:00') }),
      cardOf({ id: 'late', ...on('2026-12-27'), blocked: true }),
    ])

    expect(openTasks([{ projectKey: 'p', board }]).map((task) => task.id)).toEqual([
      'late',
      'first',
      'free',
      'held',
    ])
  })
})
