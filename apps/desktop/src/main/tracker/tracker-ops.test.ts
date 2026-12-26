import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerBoard } from '@shared/tracker'

import { PLACE, trackerKit } from './tracker-test-kit'

const DAY = 24 * 60 * 60 * 1000

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

/** Доска с листом канбана и колонкой. */
const boardKit = async (now?: () => number) => {
  const kit = await trackerKit(now ? { now } : {})

  kits.push(kit)

  const listId = await kit.make({
    kind: 'list.create',
    title: 'Релиз',
    template: 'board',
    columns: [],
  })
  const groupId = await kit.make({ kind: 'group.create', listId, title: 'Неделя 1' })
  const card = (title: string, extra: { beforeId?: string } = {}) =>
    kit.make({ kind: 'card.create', groupId, fields: { title }, ...extra })

  return { ...kit, listId, groupId, card }
}

const titles = (board: TrackerBoard) => board.lists[0]?.groups[0]?.tasks.map((task) => task.title)

describe('доска', () => {
  it('задачи по порядку', async () => {
    const { card, service } = await boardKit()
    const first = await card('A')

    await card('B')
    await card('C', { beforeId: first })

    expect(titles(await service.board(PLACE))).toEqual(['C', 'A', 'B'])
  })

  it('выполненная задача остаётся на месте и помнит время', async () => {
    const { card, apply } = await boardKit(() => 5000)
    const first = await card('A')

    await card('B')
    const { board } = await apply({ kind: 'card.update', id: first, fields: { done: true } })
    const tasks = board.lists[0]?.groups[0]?.tasks ?? []

    expect(tasks.map((task) => [task.title, task.done, task.doneAt])).toEqual([
      ['A', true, 5000],
      ['B', false, null],
    ])

    const undone = await apply({ kind: 'card.update', id: first, fields: { done: false } })

    expect(undone.board.lists[0]?.groups[0]?.tasks[0]?.doneAt).toBeNull()
  })

  it('карточка переезжает в другую группу и меняет место в своей', async () => {
    const { card, apply, make, listId, groupId } = await boardKit()
    const a = await card('A')
    const b = await card('B')
    const other = await make({ kind: 'group.create', listId, title: 'Неделя 2' })

    await apply({ kind: 'card.move', id: b, groupId, beforeId: a })
    const { board } = await apply({ kind: 'card.move', id: a, groupId: other, beforeId: null })
    const groups = board.lists[0]?.groups ?? []

    expect(groups.map((group) => group.tasks.map((task) => task.title))).toEqual([['B'], ['A']])
  })

  it('удаление карточки, Undo возвращает её', async () => {
    const { card, apply } = await boardKit()
    const a = await card('A')
    const removed = await apply({ kind: 'card.delete', id: a })

    expect(removed.removed).toEqual([a])
    expect(titles(removed.board)).toEqual([])

    const back = await apply({ kind: 'undelete', ids: removed.removed })

    expect(titles(back.board)).toEqual(['A'])
  })

  it('проверки полей', async () => {
    const kit = await boardKit()
    const a = await kit.card('A')
    const refuse = (fields: Record<string, unknown>) =>
      kit.service.apply(PLACE, { kind: 'card.update', id: a, fields })

    expect(await refuse({ title: '   ' })).toEqual({ ok: false, code: 'badTitle' })
    expect(await refuse({ due: { date: '2026-02-30', time: null } })).toEqual({
      ok: false,
      code: 'badDue',
    })
    expect(await refuse({ due: { date: '2026-02-03', time: '24:00' } })).toEqual({
      ok: false,
      code: 'badDue',
    })
    expect(await refuse({ scenario: { scenarioId: '', scope: 'project' } })).toEqual({
      ok: false,
      code: 'badScenario',
    })

    const fine = await kit.apply({
      kind: 'card.update',
      id: a,
      fields: { due: { date: '2026-11-21', time: '09:30' }, priority: 1, subtitle: ' sub ' },
    })
    const task = fine.board.lists[0]?.groups[0]?.tasks[0]

    expect([task?.due, task?.priority, task?.subtitle]).toEqual([
      { date: '2026-11-21', time: '09:30' },
      1,
      'sub',
    ])
  })
})

describe('листы', () => {
  it('архив: не правится, возвращается, удаляется сам через 30 дней', async () => {
    let now = 1_000_000
    const kit = await boardKit(() => now)

    await kit.apply({ kind: 'list.archive', id: kit.listId })
    const refused = await kit.service.apply(PLACE, {
      kind: 'group.create',
      listId: kit.listId,
      title: 'X',
    })

    expect(refused).toEqual({ ok: false, code: 'archived' })

    const back = await kit.apply({ kind: 'list.restore', id: kit.listId })

    expect(back.board.lists.map((list) => list.title)).toEqual(['Релиз'])

    const archived = await kit.apply({ kind: 'list.archive', id: kit.listId })

    expect(archived.board.archived[0]?.purgeAt).toBe(now + 30 * DAY)

    now += 30 * DAY
    await kit.service.close()

    const later = await trackerKit({ now: () => now, book: kit.book })

    kits.push(later)

    expect((await later.service.board(PLACE)).archived).toEqual([])
  })

  it('порядок вкладок и правка другой доски', async () => {
    const kit = await boardKit()
    const second = await kit.make({
      kind: 'list.create',
      title: 'Второй',
      template: 'board',
      columns: [],
    })
    const moved = await kit.apply({ kind: 'list.move', id: second, beforeId: kit.listId })

    expect(moved.board.lists.map((list) => list.title)).toEqual(['Второй', 'Релиз'])

    const elsewhere = await kit.service.apply(
      { rootPath: '/work/other', name: 'other', home: false },
      { kind: 'list.update', id: second, title: 'Чужой' },
    )

    expect(elsewhere).toEqual({ ok: false, code: 'wrongBoard' })
  })

  it('вставка между двумя задачами с одним местом встаёт между ними', async () => {
    const kit = await boardKit()
    const a = await kit.card('A')
    const b = await kit.card('B')

    // Две машины поставили задачи в одну мс: места совпали, порядок решает id.
    kit.book.write(b, { rank: kit.book.get(a)?.fields.rank?.[0] })

    const [first, second] = [a, b].sort()
    const added = await kit.make({
      kind: 'card.create',
      groupId: kit.groupId,
      beforeId: second ?? null,
      fields: { title: 'Между' },
    })
    const ids = (await kit.service.board(PLACE)).lists[0]?.groups[0]?.tasks.map((task) => task.id)

    expect(ids).toEqual([first, added, second])
  })

  it('бросок среди многих с одним местом соседей не переставляет', async () => {
    const kit = await boardKit()
    const ids = [await kit.card('A'), await kit.card('B'), await kit.card('C'), await kit.card('D')]
    const last = await kit.card('Последняя')

    // Первые карточки разных колонок прежней недели сошлись в одном дне с одним местом.
    for (const id of ids) kit.book.write(id, { rank: kit.book.get(ids[0] ?? '')?.fields.rank?.[0] })

    const [first, ...rest] = [...ids].sort()
    const added = await kit.make({
      kind: 'card.create',
      groupId: kit.groupId,
      beforeId: rest[0] ?? null,
      fields: { title: 'Между' },
    })
    const now = (await kit.service.board(PLACE)).lists[0]?.groups[0]?.tasks.map((task) => task.id)

    expect(now).toEqual([first, added, ...rest, last])
  })

  it('карточка больше потолка облака в байтах - отказ, а не вечное «syncing»', async () => {
    const kit = await boardKit()
    const a = await kit.card('A')
    const outcome = await kit.service.apply(PLACE, {
      kind: 'card.update',
      id: a,
      fields: {
        description: 'ж'.repeat(20_000),
        scenario: {
          scenarioId: 'x',
          scope: 'project',
          provider: null,
          inputs: { task: 'щ'.repeat(19_000) },
        },
      },
    })

    expect(outcome).toEqual({ ok: false, code: 'tooLong' })
  })
})
