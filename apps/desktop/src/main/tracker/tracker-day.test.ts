import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerBoard } from '@shared/tracker'
import { dayGroupId } from '@shared/tracker-days'

import { scenario } from './tracker-scenarios-fake'
import { PLACE, runsKit, trackerKit } from './tracker-test-kit'

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

const THURSDAY = '2026-12-24'
const FRIDAY = '2026-12-25'

/** Недельный лист; card - карточка в день (null - без срока). */
const weekKit = async () => {
  const kit = await trackerKit()

  kits.push(kit)

  const listId = await kit.make({ kind: 'list.create', title: 'Main', template: 'week' })
  const day = (date: string | null) => dayGroupId(listId, date)
  const card = (title: string, date: string | null, fields: Record<string, unknown> = {}) =>
    kit.make({ kind: 'card.create', groupId: day(date), fields: { title, ...fields } })

  return { ...kit, listId, day, card }
}

/** Дни листа и заголовки в них. */
const days = (board: TrackerBoard) =>
  board.lists[0]?.groups.map((group) => [group.day, group.tasks.map((task) => task.title)])

const cardOn = (board: TrackerBoard, id: string) =>
  board.lists
    .flatMap((list) => list.groups.flatMap((group) => group.tasks))
    .find((one) => one.id === id)

describe('недельный лист (ADR 0289): место карточки - её срок', () => {
  it('дни по порядку, пустых нет, без срока - последними; день новой карточки - её срок', async () => {
    const { card, service } = await weekKit()

    await card('Потом', null)
    await card('Пт', FRIDAY)

    const thursday = await card('Чт', THURSDAY)
    const board = await service.board(PLACE)

    expect(days(board)).toEqual([
      [THURSDAY, ['Чт']],
      [FRIDAY, ['Пт']],
      [null, ['Потом']],
    ])
    expect(cardOn(board, thursday)?.due).toEqual({ date: THURSDAY, time: null })
    expect(board.lists[0]?.groups.map((group) => group.title)).toEqual([
      'Thu, Dec 24',
      'Fri, Dec 25',
      'No date',
    ])
  })

  it('карточка на сам лист встаёт в день своего срока', async () => {
    const { make, listId, service } = await weekKit()

    await make({
      kind: 'card.create',
      groupId: listId,
      fields: { title: 'A', due: { date: FRIDAY, time: '09:00' } },
    })
    await make({ kind: 'card.create', groupId: listId, fields: { title: 'B' } })

    expect(days(await service.board(PLACE))).toEqual([
      [FRIDAY, ['A']],
      [null, ['B']],
    ])
  })

  it('перенос в другой день меняет срок, время остаётся; в «без срока» - снимает срок и повтор', async () => {
    const { card, apply, day } = await weekKit()
    const id = await card('A', THURSDAY, {
      due: { date: THURSDAY, time: '17:45' },
      repeat: { every: 1, unit: 'week', weekdays: [4], start: THURSDAY, fromDone: false },
    })

    await card('B', FRIDAY)

    const moved = await apply({ kind: 'card.move', id, groupId: day(FRIDAY), beforeId: null })

    expect(days(moved.board)).toEqual([[FRIDAY, ['B', 'A']]])
    expect(cardOn(moved.board, id)?.due).toEqual({ date: FRIDAY, time: '17:45' })

    const cleared = await apply({ kind: 'card.move', id, groupId: day(null), beforeId: null })

    expect(cardOn(cleared.board, id)).toMatchObject({ due: null, repeat: null })
  })

  it('смена срока переносит карточку в её день, последней', async () => {
    const { card, apply } = await weekKit()
    const id = await card('A', THURSDAY)

    await card('B', '2027-01-05')

    const { board } = await apply({
      kind: 'card.update',
      id,
      fields: { due: { date: '2027-01-05', time: null } },
    })

    expect(days(board)).toEqual([['2027-01-05', ['B', 'A']]])
  })

  it('порядок внутри дня срока не трогает; сортировка дня - по его карточкам', async () => {
    const { card, apply, day } = await weekKit()
    const a = await card('A', THURSDAY, { due: { date: THURSDAY, time: '10:00' } })
    const b = await card('B', THURSDAY)

    const moved = await apply({ kind: 'card.move', id: b, groupId: day(THURSDAY), beforeId: a })

    expect(days(moved.board)).toEqual([[THURSDAY, ['B', 'A']]])
    expect(cardOn(moved.board, a)?.due?.time).toBe('10:00')

    const sorted = await apply({ kind: 'group.sort', id: day(THURSDAY), order: [a, b] })

    expect(days(sorted.board)).toEqual([[THURSDAY, ['A', 'B']]])
  })

  it('колонок у недельного листа нет; день чужого или не недельного листа - не место', async () => {
    const { service, listId, make } = await weekKit()
    const board = await make({ kind: 'list.create', title: 'Kanban', template: 'board' })

    expect(await service.apply(PLACE, { kind: 'group.create', listId, title: 'X' })).toEqual({
      ok: false,
      code: 'notBoard',
    })
    expect(
      await service.apply(PLACE, {
        kind: 'card.create',
        groupId: dayGroupId(board, THURSDAY),
        fields: { title: 'X' },
      }),
    ).toEqual({ ok: false, code: 'notFound' })
  })

  it('карточка, чей сценарий в очереди, в другой день не переносится, а в своём - двигается', async () => {
    const kit = await runsKit([])

    kits.push(kit)

    const listId = await kit.make({ kind: 'list.create', title: 'W', template: 'week' })
    const id = await kit.make({
      kind: 'card.create',
      groupId: dayGroupId(listId, THURSDAY),
      fields: { title: 'A' },
    })

    // Сделана сценарием: её срок - поле его прогона (ADR 0110).
    kit.book.write(id, { done: true, doneByRun: true })

    const move = (date: string) =>
      kit.service.apply(PLACE, {
        kind: 'card.move',
        id,
        groupId: dayGroupId(listId, date),
        beforeId: null,
      })

    expect(await move(FRIDAY)).toEqual({ ok: false, code: 'locked' })
    expect(await move(THURSDAY)).toMatchObject({ ok: true })
  })

  it('закрытую сценарием, что стоит по подзадаче, переносят её дни, а срок остаётся сценарию (ADR 0296)', async () => {
    const kit = await runsKit([scenario('fix', ['task'])])

    kits.push(kit)

    const listId = await kit.make({ kind: 'list.create', title: 'W', template: 'week' })
    const create = (title: string, step: { text: string; due?: { date: string; time: null } }) =>
      kit.make({
        kind: 'card.create',
        groupId: dayGroupId(listId, THURSDAY),
        fields: {
          title,
          scenario: { scenarioId: 'fix', scope: 'project', provider: null, inputs: {} },
        },
        subtasks: [step],
      })
    const own = await create('A', { text: 'Send', due: { date: THURSDAY, time: null } })
    const byDue = await create('B', { text: 'Send' })

    for (const cardId of [own, byDue])
      await kit.runs.send(PLACE, {
        source: { kind: 'card', cardId },
        target: { kind: 'new', worktree: false },
      })

    const move = (id: string) =>
      kit.service.apply(PLACE, {
        kind: 'card.move',
        id,
        groupId: dayGroupId(listId, FRIDAY),
        beforeId: null,
      })

    expect(await move(own)).toMatchObject({ ok: true })
    expect(await move(byDue)).toEqual({ ok: false, code: 'locked' })

    const cards = (await kit.service.board(PLACE)).lists.flatMap((list) =>
      list.groups.flatMap((group) => group.tasks),
    )

    expect(cards.find((one) => one.id === own)).toMatchObject({
      lock: 'run',
      due: { date: THURSDAY },
      day: { date: FRIDAY },
    })
  })
})
