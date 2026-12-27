import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerBoard } from '@shared/tracker'
import { dayGroupId } from '@shared/tracker-days'

import { PLACE, trackerKit } from './tracker-test-kit'

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

/** Канбан с колонками по умолчанию: To do, In progress, Done. */
const boardKit = async () => {
  const kit = await trackerKit({ now: () => 5000 })

  kits.push(kit)

  const listId = await kit.make({ kind: 'list.create', title: 'Main', template: 'board' })
  const groups = (await kit.service.board(PLACE)).lists[0]?.groups ?? []
  const [todo = '', doing = '', done = ''] = groups.map((group) => group.id)
  const card = (title: string, groupId = todo, fields: Record<string, unknown> = {}) =>
    kit.make({ kind: 'card.create', groupId, fields: { title, ...fields } })

  return { ...kit, listId, todo, doing, done, card }
}

/** Колонки листа: название и карточки, сделанные - со звёздочкой. */
const columns = (board: TrackerBoard) =>
  board.lists[0]?.groups.map((group) => [
    group.title,
    group.tasks.map((task) => `${task.title}${task.done ? '*' : ''}`),
  ])

describe('колонка сделанного (ADR 0289)', () => {
  it('новый канбан - с колонками, последняя - сделанного', async () => {
    const { service } = await boardKit()
    const board = await service.board(PLACE)

    expect(board.lists[0]?.groups.map((group) => [group.title, group.done])).toEqual([
      ['To do', false],
      ['In progress', false],
      ['Done', true],
    ])
  })

  it('отмеченная уезжает в неё первой, снятая галочка возвращает, откуда уехала', async () => {
    const { card, doing, apply } = await boardKit()
    const a = await card('A', doing)
    const b = await card('B')

    await apply({ kind: 'card.update', id: a, fields: { done: true } })

    const both = await apply({ kind: 'card.update', id: b, fields: { done: true } })

    expect(columns(both.board)).toEqual([
      ['To do', []],
      ['In progress', []],
      ['Done', ['B*', 'A*']],
    ])

    const back = await apply({ kind: 'card.update', id: a, fields: { done: false } })

    expect(columns(back.board)).toEqual([
      ['To do', []],
      ['In progress', ['A']],
      ['Done', ['B*']],
    ])
  })

  it('перенесённая в неё - сделана, из неё - снова открыта', async () => {
    const { card, doing, done, apply } = await boardKit()
    const a = await card('A')
    const closed = await apply({ kind: 'card.move', id: a, groupId: done, beforeId: null })

    expect(columns(closed.board)?.[2]).toEqual(['Done', ['A*']])

    const opened = await apply({ kind: 'card.move', id: a, groupId: doing, beforeId: null })

    expect(columns(opened.board)?.[1]).toEqual(['In progress', ['A']])
  })

  it('ждущую в неё не перенести; повторяющаяся остаётся на месте со следующим сроком', async () => {
    const { card, done, service, apply } = await boardKit()
    const a = await card('A')
    const waits = await card('B', undefined, { blockedBy: [a] })
    const weekly = await card('W', undefined, {
      due: { date: '2027-01-04', time: null },
      repeat: { every: 1, unit: 'week', weekdays: [1], start: '2027-01-04', fromDone: false },
    })

    expect(
      await service.apply(PLACE, { kind: 'card.move', id: waits, groupId: done, beforeId: null }),
    ).toEqual({ ok: false, code: 'blocked' })

    const moved = await apply({ kind: 'card.move', id: weekly, groupId: done, beforeId: null })

    expect(moved.repeated?.due).toEqual({ date: '2027-01-11', time: null })
    expect(columns(moved.board)?.[0]).toEqual(['To do', ['A', 'W', 'B']])
  })

  it('сделанная рождается в ней, а рождённая в ней - сделана', async () => {
    const { card, done, service } = await boardKit()

    await card('A', undefined, { done: true })
    await card('B', done)

    expect(columns(await service.board(PLACE))).toEqual([
      ['To do', []],
      ['In progress', []],
      ['Done', ['A*', 'B*']],
    ])
  })

  it('на листе она одна; без неё сделанное остаётся в своей колонке', async () => {
    const { card, doing, done, apply } = await boardKit()
    const a = await card('A')

    const other = await apply({ kind: 'group.update', id: doing, done: true })

    expect(other.board.lists[0]?.groups.map((group) => group.done)).toEqual([false, true, false])

    await apply({ kind: 'group.update', id: doing, done: false })

    const { board } = await apply({ kind: 'card.update', id: a, fields: { done: true } })

    expect(columns(board)?.[0]).toEqual(['To do', ['A*']])
    expect(done).not.toBe(doing)
  })

  it('из колонки в день недельного листа: срок - день, сделанная открыта снова', async () => {
    const { card, make, apply } = await boardKit()
    const a = await card('A', undefined, { done: true })
    const week = await make({ kind: 'list.create', title: 'Weeks', template: 'week' })
    const { board } = await apply({
      kind: 'card.move',
      id: a,
      groupId: dayGroupId(week, '2026-12-24'),
      beforeId: null,
    })

    expect(board.lists[1]?.groups[0]?.tasks[0]).toMatchObject({
      title: 'A',
      done: false,
      due: { date: '2026-12-24', time: null },
    })
  })
})
