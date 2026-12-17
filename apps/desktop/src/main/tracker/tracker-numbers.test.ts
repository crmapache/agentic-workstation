import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerBoard } from '@shared/tracker'

import type { TrackerBook } from './tracker-book'
import { healNumbers, cardNumberOf } from './tracker-numbers'
import type { TrackerPlace } from './tracker-spaces'
import { PLACE, bookIn, trackerKit } from './tracker-test-kit'

const OTHER: TrackerPlace = { rootPath: '/work/site', name: 'site', home: false }

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

/** Доска проекта IDE с группой; card - новая задача в ней. */
const groupIn = async (
  kit: Awaited<ReturnType<typeof trackerKit>>,
  place: TrackerPlace = PLACE,
) => {
  const projectId = await kit.make({ kind: 'project.create', title: 'P' }, place)
  const flowId = await kit.make({ kind: 'flow.create', projectId, title: 'F' }, place)
  const groupId = await kit.make({ kind: 'group.create', flowId, title: 'G' }, place)

  return (title: string, followUpOf?: string) =>
    kit.make(
      { kind: 'card.create', groupId, fields: { title }, ...(followUpOf ? { followUpOf } : {}) },
      place,
    )
}

const numbersOf = (board: TrackerBoard) =>
  board.projects[0]?.flows[0]?.groups[0]?.tasks.flatMap((task) => [
    [task.title, task.number],
    ...task.followUps.map((one) => [one.title, one.number]),
  ])

/** Карточка в книге в обход правок - как пришла бы с машины, где номеров ещё не было. */
const bare = (book: TrackerBook, title: string, extra: Record<string, unknown> = {}) =>
  book.create('card', { title, group: 'g', parent: '', rank: 'a', ...extra })

const numberIn = (book: TrackerBook, id: string) => {
  const record = book.get(id)

  return record ? cardNumberOf(record) : null
}

describe('номер карточки', () => {
  it('один счёт на все проекты: задачи и продолжения по порядку создания', async () => {
    const kit = await trackerKit()

    kits.push(kit)

    const here = await groupIn(kit)
    const there = await groupIn(kit, OTHER)
    const first = await here('A')

    await there('B')
    await here('A2', first)
    await there('C')

    expect(numbersOf(await kit.service.board(PLACE))).toEqual([
      ['A', 1],
      ['A2', 3],
    ])
    expect(numbersOf(await kit.service.board(OTHER))).toEqual([
      ['B', 2],
      ['C', 4],
    ])
  })

  it('номер удалённой карточки второй раз не выдаётся, правкой его не сменить', async () => {
    const kit = await trackerKit()

    kits.push(kit)

    const card = await groupIn(kit)

    const first = await card('A')
    const second = await card('B')

    await kit.apply({ kind: 'card.delete', id: second })
    await card('C')
    await kit.apply({
      kind: 'card.update',
      id: first,
      fields: { title: 'A', number: 3 } as never,
    })

    expect(numbersOf(await kit.service.board(PLACE))).toEqual([
      ['A', 1],
      ['C', 3],
    ])
  })

  it('карточкам без номера номера раздаются по порядку создания, удалённым - нет', async () => {
    const book = await bookIn()
    const old = bare(book, 'старая')
    const gone = bare(book, 'удалённая', { deleted: true })
    const fresh = bare(book, 'новая')

    book.write(fresh, { number: 7 })

    expect(healNumbers(book)).toBe(true)
    expect([numberIn(book, old), numberIn(book, gone), numberIn(book, fresh)]).toEqual([8, null, 7])
    expect(healNumbers(book)).toBe(false)
  })

  it('один номер у двух карточек остаётся у той, кому его записали раньше', async () => {
    const book = await bookIn()
    const first = bare(book, 'первая', { number: 5 })
    const second = bare(book, 'вторая', { number: 5 })
    const third = bare(book, 'третья', { number: 6 })

    healNumbers(book)

    expect([numberIn(book, first), numberIn(book, second), numberIn(book, third)]).toEqual([
      5, 7, 6,
    ])
  })

  it('две машины с одними записями раздают одни и те же номера', async () => {
    const left = await bookIn()
    const ids = ['a', 'b', 'c'].map((title) => bare(left, title))
    const right = await bookIn()

    right.absorb(left.outgoing().map((one) => ({ ...one, rev: 1 })))
    healNumbers(left)
    healNumbers(right)

    expect(ids.map((id) => numberIn(right, id))).toEqual(ids.map((id) => numberIn(left, id)))
    expect(ids.map((id) => numberIn(left, id))).toEqual([1, 2, 3])
  })

  it('с облаком номера старым карточкам раздаются только после сверки', async () => {
    const book = await bookIn()
    const old = bare(book, 'старая')
    const kit = await trackerKit({ book, waitForSync: true })

    kits.push(kit)

    expect(numberIn(book, old)).toBeNull()

    kit.service.markSynced()

    expect(numberIn(book, old)).toBe(1)
  })

  it('возвращённая карточка без номера получает его сразу', async () => {
    const book = await bookIn()
    const kit = await trackerKit({ book })

    kits.push(kit)

    const card = await groupIn(kit)

    await card('A')
    const gone = bare(book, 'удалённая до номеров', { deleted: true })

    book.write(gone, { deleted: false })

    expect(numberIn(book, gone)).toBe(2)
  })
})
