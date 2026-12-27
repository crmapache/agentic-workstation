import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerBoard } from '@shared/tracker'
import { dayGroupId } from '@shared/tracker-days'

import { PLACE, trackerKit } from './tracker-test-kit'

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

const MONDAY = '2026-12-28'
const TUESDAY = '2026-12-29'
const waits = (done = false) => ({ obstacles: [{ id: '', text: 'access', done }] })

/** Недельный лист с днём A, B, C, D: все доступны. */
const dayKit = async () => {
  let clock = 1000
  const kit = await trackerKit({ now: () => (clock += 1) })

  kits.push(kit)

  const listId = await kit.make({ kind: 'list.create', title: 'Main', template: 'week' })
  const monday = dayGroupId(listId, MONDAY)
  const tuesday = dayGroupId(listId, TUESDAY)
  const card = (title: string, fields: Record<string, unknown> = {}, groupId = monday) =>
    kit.make({ kind: 'card.create', groupId, fields: { title, ...fields } })
  const [a, b, c, d] = [await card('A'), await card('B'), await card('C'), await card('D')]
  const update = (id: string, fields: Record<string, unknown>) =>
    kit.apply({ kind: 'card.update', id, fields })
  const move = (id: string, beforeId: string | null, groupId = monday) =>
    kit.apply({ kind: 'card.move', id, groupId, beforeId })

  return { ...kit, monday, tuesday, card, update, move, a, b, c, d }
}

/** Карточки листа сверху вниз по группам: заблокированные - с замком, сделанные - со звёздочкой. */
const rows = (board: TrackerBoard) =>
  board.lists[0]?.groups.map((group) =>
    group.tasks
      .map((task) => `${task.title}${task.done ? '*' : ''}${task.blocked ? '#' : ''}`)
      .join(' '),
  )

describe('заблокированные - под доступными (ADR 0300)', () => {
  it('ждёт обстоятельства, задачи или всеми подзадачами - уходит вниз; отпустило - на прежнее место', async () => {
    const { apply, update, make, service, a, b, c, d } = await dayKit()

    await update(a, waits())
    await update(b, { blockedBy: [d] })

    const step = await make({
      kind: 'subtask.create',
      cardId: c,
      items: [{ text: 'Merge', waits: 'review' }],
    })

    expect(rows(await service.board(PLACE))).toEqual(['D A# B# C#'])
    expect(
      rows((await apply({ kind: 'subtask.update', id: step, fields: { waits: '' } })).board),
    ).toEqual(['C D A# B#'])
    expect(rows((await update(a, waits(true))).board)).toEqual(['A C D B#'])
    expect(rows((await update(d, { done: true })).board)).toEqual(['A B C D*'])
  })

  it('хоть одну подзадачу можно делать - карточка доступна и стоит, где стояла', async () => {
    const { apply, service, a } = await dayKit()

    await apply({
      kind: 'subtask.create',
      cardId: a,
      items: [{ text: 'Merge', waits: 'review' }, { text: 'Write notes' }],
    })

    expect(rows(await service.board(PLACE))).toEqual(['A B C D'])
  })

  it('новая и брошенная в конец - под доступные, а не под заблокированные', async () => {
    const { card, move, update, service, a, b, d } = await dayKit()

    await update(d, waits())
    await card('E')
    expect(rows(await service.board(PLACE))).toEqual(['A B C E D#'])
    expect(rows((await move(a, null)).board)).toEqual(['B C E A D#'])
    expect(rows((await move(b, d)).board)).toEqual(['C E A B D#'])
  })

  it('заблокированную двигают среди заблокированных; над доступными она - первая из них', async () => {
    const { card, move, update, tuesday, a, b, c } = await dayKit()

    await update(b, waits())
    await update(c, waits())

    const x = await card('X', waits(), tuesday)

    expect(rows((await move(x, a)).board)).toEqual(['A D X# B# C#'])
    expect(rows((await move(c, b)).board)).toEqual(['A D X# C# B#'])
    expect(rows((await move(x, null)).board)).toEqual(['A D C# B# X#'])
  })

  it('новая заблокированная встаёт перед названной заблокированной', async () => {
    const { make, update, service, monday, c, d } = await dayKit()

    await update(c, waits())
    await update(d, waits())
    await make({
      kind: 'card.create',
      groupId: monday,
      beforeId: d,
      fields: { title: 'E' },
      subtasks: [{ text: 'Merge', waits: 'review' }],
    })

    expect(rows(await service.board(PLACE))).toEqual(['A B C# E# D#'])
  })

  it('подзадача, что стала карточкой: доступная - под своей, ждущая - среди заблокированных', async () => {
    const { apply, make, update, service, a, b } = await dayKit()

    await update(b, waits())

    const free = await make({ kind: 'subtask.create', cardId: a, items: [{ text: 'Free' }] })
    const held = await make({
      kind: 'subtask.create',
      cardId: a,
      items: [{ text: 'Held', waits: 'review' }],
    })

    await apply({ kind: 'subtask.extract', id: free })
    await apply({ kind: 'subtask.extract', id: held })

    expect(rows(await service.board(PLACE))).toEqual(['A Free C D Held# B#'])
  })

  it('колонка канбана - так же, а колонка сделанного - порядком от руки', async () => {
    const kit = await trackerKit()

    kits.push(kit)

    const listId = await kit.make({ kind: 'list.create', title: 'P', template: 'board' })
    const list = (await kit.service.board(PLACE)).lists.find((one) => one.id === listId)
    const [todo, done] = [list?.groups[0]?.id ?? '', list?.groups.at(-1)?.id ?? '']
    const make = (title: string, groupId: string) =>
      kit.make({ kind: 'card.create', groupId, fields: { title } })
    const a = await make('A', todo)

    await make('B', todo)

    const x = await make('X', done)
    const y = await make('Y', done)

    await kit.apply({ kind: 'card.move', id: y, groupId: done, beforeId: x })

    const { board } = await kit.apply({ kind: 'card.update', id: a, fields: waits() })

    expect(rows(board)?.[0]).toBe('B A#')
    expect(rows(board)?.at(-1)).toBe('Y* X*')
  })
})
