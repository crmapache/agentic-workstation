import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerCard, TrackerBoard, TrackerCardFields } from '@shared/tracker'

import { PLACE, trackerKit } from './tracker-test-kit'

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

/** Доска с одной группой; card - задача в её конце. */
const boardKit = async (options: Parameters<typeof trackerKit>[0] = {}) => {
  const kit = await trackerKit(options)

  kits.push(kit)

  const projectId = await kit.make({ kind: 'project.create', title: 'P' })
  const flowId = await kit.make({ kind: 'flow.create', projectId, title: 'F' })
  const groupId = await kit.make({ kind: 'group.create', flowId, title: 'G' })
  const card = (title: string, fields: Partial<TrackerCardFields> = {}) =>
    kit.make({ kind: 'card.create', groupId, fields: { title, ...fields } })
  const update = (id: string, fields: Partial<TrackerCardFields>) =>
    kit.service.apply(PLACE, { kind: 'card.update', id, fields })

  return { ...kit, flowId, groupId, card, update }
}

const cardsOf = (board: TrackerBoard): TrackerCard[] =>
  board.projects.flatMap((project) =>
    project.flows.flatMap((flow) => flow.groups.flatMap((group) => group.tasks)),
  )

const cardIn = (board: TrackerBoard, id: string) => cardsOf(board).find((one) => one.id === id)

describe('задача ждёт другие (ADR 0230)', () => {
  it('ждущая недоступна, пока не сделаны все, кого она ждёт', async () => {
    const kit = await boardKit()
    const a = await kit.card('A')
    const b = await kit.card('B')
    const c = await kit.card('C', { blockedBy: [a, b] })
    let board = await kit.service.board(PLACE)

    expect(cardIn(board, c)).toMatchObject({
      blocked: true,
      blockedBy: [a, b],
      blockers: [
        { id: a, title: 'A', done: false },
        { id: b, title: 'B', done: false },
      ],
    })
    expect(cardIn(board, a)?.unblocks).toEqual([
      { id: c, number: expect.any(Number) as number, title: 'C', done: false },
    ])
    expect(await kit.update(c, { done: true })).toEqual({ ok: false, code: 'blocked' })
    expect(await kit.update(c, { doing: true })).toEqual({ ok: false, code: 'blocked' })

    await kit.update(a, { done: true })
    board = await kit.service.board(PLACE)
    expect(cardIn(board, c)?.blocked).toBe(true)
    expect(cardIn(board, c)?.blockers.map((one) => one.done)).toEqual([true, false])

    await kit.update(b, { done: true })
    expect(cardIn(await kit.service.board(PLACE), c)?.blocked).toBe(false)
    expect((await kit.update(c, { done: true })).ok).toBe(true)
  })

  it('снятая галочка той, кого ждут, снова держит ждущую, а сделанную ждущую - нет', async () => {
    const kit = await boardKit()
    const a = await kit.card('A', { done: true })
    const b = await kit.card('B', { blockedBy: [a] })
    const c = await kit.card('C', { blockedBy: [a] })

    await kit.update(c, { done: true })
    const { board } = await kit.apply({ kind: 'card.update', id: a, fields: { done: false } })

    expect([cardIn(board, b)?.blocked, cardIn(board, c)?.blocked]).toEqual([true, false])
  })

  it('ждать себя, по кругу, чужую доску и несуществующую нельзя', async () => {
    const kit = await boardKit()
    const a = await kit.card('A')
    const b = await kit.card('B', { blockedBy: [a] })
    const c = await kit.card('C', { blockedBy: [b] })

    expect(await kit.update(a, { blockedBy: [a] })).toEqual({ ok: false, code: 'badBlocker' })
    expect(await kit.update(a, { blockedBy: [c] })).toEqual({ ok: false, code: 'badBlocker' })
    expect(await kit.update(a, { blockedBy: ['nope'] })).toEqual({ ok: false, code: 'badBlocker' })
    expect(await kit.update(a, { blockedBy: 'x' as never })).toEqual({
      ok: false,
      code: 'badBlocker',
    })

    const other = { rootPath: '/work/other', name: 'other', home: false }
    const project = await kit.make({ kind: 'project.create', title: 'O' }, other)
    const flow = await kit.make({ kind: 'flow.create', projectId: project, title: 'F' }, other)
    const group = await kit.make({ kind: 'group.create', flowId: flow, title: 'G' }, other)
    const foreign = await kit.make(
      { kind: 'card.create', groupId: group, fields: { title: 'X' } },
      other,
    )

    expect(await kit.update(a, { blockedBy: [foreign] })).toEqual({
      ok: false,
      code: 'badBlocker',
    })
  })

  it('удалённую ждать незачем, Undo удаления снова держит', async () => {
    const kit = await boardKit()
    const a = await kit.card('A')
    const b = await kit.card('B', { blockedBy: [a] })
    const removed = await kit.apply({ kind: 'card.delete', id: a })

    expect(cardIn(removed.board, b)).toMatchObject({ blocked: false, blockers: [], blockedBy: [] })

    const back = await kit.apply({ kind: 'undelete', ids: removed.removed })

    expect(cardIn(back.board, b)?.blocked).toBe(true)
  })

  it('сделанный круг повторяющейся отпускает ждущих, Undo круга - снова держит', async () => {
    // 2026-12-17 12:00 местного времени.
    const now = new Date(2026, 11, 17, 12).getTime()
    const kit = await boardKit({ now: () => now })
    const meeting = await kit.card('Встреча', {
      due: { date: '2026-12-17', time: null },
      repeat: { every: 1, unit: 'week', weekdays: [], start: '', fromDone: false },
    })
    const notes = await kit.card('Итоги', { blockedBy: [meeting] })

    expect(cardIn(await kit.service.board(PLACE), notes)?.blocked).toBe(true)

    const round = await kit.apply({ kind: 'card.update', id: meeting, fields: { done: true } })

    expect(cardIn(round.board, meeting)).toMatchObject({ done: false, due: { date: '2026-12-24' } })
    expect(cardIn(round.board, notes)?.blocked).toBe(false)

    await kit.update(notes, { done: true })

    // Следующий круг снова открывает сделанную ждущую - её черёд в новом круге, и ждать ей нечего.
    const next = await kit.apply({ kind: 'card.update', id: meeting, fields: { done: true } })

    expect(cardIn(next.board, notes)).toMatchObject({ done: false, blocked: false })

    for (const op of next.repeated?.undo ?? []) await kit.apply(op)

    const undone = await kit.service.board(PLACE)

    expect(cardIn(undone, meeting)?.due?.date).toBe('2026-12-24')
    expect(cardIn(undone, notes)).toMatchObject({ done: true, blocked: false })

    for (const op of round.repeated?.undo ?? []) await kit.apply(op)

    await kit.update(notes, { done: false })
    expect(cardIn(await kit.service.board(PLACE), notes)?.blocked).toBe(true)
  })
})

describe('продолжения прежних версий (ADR 0120 → 0230)', () => {
  it('становятся задачами под своей задачей, каждая ждёт предыдущую', async () => {
    const kit = await boardKit()
    const a = await kit.card('A')
    const b = await kit.card('B')
    const a1 = await kit.card('A1')
    const a2 = await kit.card('A2')

    // Так их записывала прежняя версия: parent - задача, rank - место в цепочке.
    kit.book.write(a1, { parent: a, rank: 'h' }, true)
    kit.book.write(a2, { parent: a1, rank: 'p' }, true)
    kit.book.commit()

    const board = await kit.service.board(PLACE)

    expect(cardsOf(board).map((one) => [one.title, one.blockedBy])).toEqual([
      ['A', []],
      ['A1', [a]],
      ['A2', [a1]],
      ['B', []],
    ])
    expect(kit.book.get(a2)?.fields.parent?.[0]).toBe('')
    expect(b).toBeTruthy()
  })

  it('продолжение из облака после старта тоже становится задачей', async () => {
    const kit = await boardKit()
    const a = await kit.card('A')
    const f = await kit.card('F')

    kit.book.write(f, { parent: a, rank: 'z' }, true)
    kit.book.commit()

    const later = await trackerKit({ book: kit.book })

    kits.push(later)

    const card = cardIn(await later.service.board(PLACE), f)

    expect(card).toMatchObject({ blockedBy: [a], blocked: true })
  })
})
