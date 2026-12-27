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

/** Недельный лист с днём A, B, C, D; каждая правка - на миллисекунду позже прежней. */
const dayKit = async () => {
  let clock = 1000
  const kit = await trackerKit({ now: () => (clock += 1) })

  kits.push(kit)

  const listId = await kit.make({ kind: 'list.create', title: 'Main', template: 'week' })
  const monday = dayGroupId(listId, MONDAY)
  const tuesday = dayGroupId(listId, TUESDAY)
  const card = (title: string, groupId = monday, fields: Record<string, unknown> = {}) =>
    kit.make({ kind: 'card.create', groupId, fields: { title, ...fields } })
  const [a, b, c, d] = [await card('A'), await card('B'), await card('C'), await card('D')]
  const mark = (id: string, done: boolean) =>
    kit.apply({ kind: 'card.update', id, fields: { done } })
  const move = (id: string, groupId: string, beforeId: string | null) =>
    kit.apply({ kind: 'card.move', id, groupId, beforeId })

  return { ...kit, monday, tuesday, card, mark, move, a, b, c, d }
}

/** Карточки первого листа сверху вниз по группам, сделанные - со звёздочкой. */
const rows = (board: TrackerBoard) =>
  board.lists[0]?.groups.map((group) =>
    group.tasks.map((task) => `${task.title}${task.done ? '*' : ''}`).join(' '),
  )

describe('сделанные - внизу группы (ADR 0295)', () => {
  it('отмеченная сразу уходит под открытые, свежая - первой среди сделанных', async () => {
    const { mark, a, c } = await dayKit()

    expect(rows((await mark(a, true)).board)).toEqual(['B C D A*'])
    expect(rows((await mark(c, true)).board)).toEqual(['B D C* A*'])
  })

  it('снятая галочка возвращает карточку туда, где она стояла', async () => {
    const { mark, b, c } = await dayKit()

    await mark(b, true)
    await mark(c, true)

    expect(rows((await mark(b, false)).board)).toEqual(['A B D C*'])
  })

  it('новая карточка и бросок в конец встают под открытые, а не под сделанные', async () => {
    const { mark, move, card, service, monday, a, b, d } = await dayKit()

    // Сделана последняя: её место - ниже всех, и конец открытых - не после неё.
    await mark(d, true)
    await mark(a, true)
    await card('E')

    expect(rows(await service.board(PLACE))).toEqual(['B C E A* D*'])
    expect(rows((await move(b, monday, null)).board)).toEqual(['C E B A* D*'])
  })

  it('бросок перед сделанной - в конец открытых, где бы сделанная ни стояла раньше', async () => {
    const { mark, move, card, tuesday, monday, a, c } = await dayKit()
    const x = await card('X', tuesday)

    await mark(a, true)

    expect(rows((await move(x, monday, a)).board)).toEqual(['B C D X A*'])
    expect(rows((await move(c, monday, a)).board)).toEqual(['B D X C A*'])
  })

  it('открытая между открытыми встаёт точно, хоть между ними и стоит сделанная', async () => {
    const { mark, move, monday, b, c, d } = await dayKit()

    await mark(b, true)

    expect(rows((await move(d, monday, c)).board)).toEqual(['A D C B*'])
  })

  it('сделанная в другом дне - среди сделанных, по времени', async () => {
    const { mark, move, card, tuesday, a, b } = await dayKit()
    const x = await card('X', tuesday)

    await card('Y', tuesday)
    await mark(a, true)
    await mark(x, true)
    await mark(b, true)

    expect(rows((await move(a, tuesday, x)).board)?.[1]).toBe('Y X* A*')
    expect(rows((await move(b, tuesday, null)).board)?.[1]).toBe('Y B* X* A*')
  })

  it('сортировка расставляет открытые, записи сделанных не трогает', async () => {
    const { mark, apply, book, monday, a, b, c, d } = await dayKit()

    await mark(b, true)

    const was = book.get(b)?.fields['rank']
    const sorted = await apply({ kind: 'group.sort', id: monday, order: [d, b, c, a] })

    expect(rows(sorted.board)).toEqual(['D C A B*'])
    expect(book.get(b)?.fields['rank']).toEqual(was)
  })

  it('колонка канбана на листе без колонки сделанного - так же', async () => {
    const kit = await trackerKit()

    kits.push(kit)

    const listId = await kit.make({
      kind: 'list.create',
      title: 'P',
      template: 'board',
      columns: [],
    })
    const groupId = await kit.make({ kind: 'group.create', listId, title: 'All' })
    const a = await kit.make({ kind: 'card.create', groupId, fields: { title: 'A' } })

    await kit.make({ kind: 'card.create', groupId, fields: { title: 'B' } })

    const { board } = await kit.apply({ kind: 'card.update', id: a, fields: { done: true } })

    expect(rows(board)).toEqual(['B A*'])
  })
})
