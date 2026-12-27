import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerCard } from '@shared/tracker'
import type { TrackerSubtaskDraft } from '@shared/tracker-subtasks'

import { plainCloud } from '../cloud/cloud-fake'
import { PLACE, bookIn, trackerKit } from './tracker-test-kit'

type Kit = Awaited<ReturnType<typeof trackerKit>>

const kits: Kit[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

const on = (date: string) => ({ date, time: null })

/**
 * Два компьютера одного аккаунта (ADR 0102, 0296): часы общие и идут вперёд с каждой правкой, правки до
 * sync друг друга не видят. offline - между двумя sync каждый правит свою копию.
 */
const meetKit = async () => {
  let clock = new Date(2026, 11, 28, 12).getTime()
  const now = () => (clock += 1000)
  const cloud = plainCloud()
  const computer = async () => {
    const kit = await trackerKit({ now, book: await bookIn(now) })

    kits.push(kit)

    return kit
  }
  const a = await computer()
  const boardId = await a.make({ kind: 'list.create', title: 'Board', template: 'board' })
  const groups = (await a.service.board(PLACE)).lists[0]?.groups ?? []
  const card = (title: string, subtasks: TrackerSubtaskDraft[], fields: object = {}) =>
    a.make({
      kind: 'card.create',
      groupId: groups[0]?.id ?? '',
      fields: { title, ...fields },
      subtasks,
    })
  const b = await computer()
  const sync = () => {
    for (let round = 0; round < 3; round += 1) cloud.exchange(a.book, b.book)
  }
  const cards = async (kit: Kit): Promise<TrackerCard[]> =>
    (await kit.service.board(PLACE)).lists
      .filter((one) => one.id === boardId)
      .flatMap((list) => list.groups.flatMap((group) => group.tasks))
  const read = async (kit: Kit, id: string) => (await cards(kit)).find((one) => one.id === id)
  const steps = async (kit: Kit, id: string) =>
    (await read(kit, id))?.subtasks.map((one) => `${one.done ? 'x' : '-'} ${one.text}`)
  const idOf = async (kit: Kit, id: string, text: string) =>
    (await read(kit, id))?.subtasks.find((one) => one.text === text)?.id ?? ''
  const log = async (kit: Kit, id: string) =>
    (await kit.service.comments(PLACE, id))?.map((one) => one.text)
  /** Одинаково на обоих компьютерах. */
  const both = async <T>(look: (kit: Kit) => Promise<T>): Promise<T> => {
    const [here, there] = [await look(a), await look(b)]

    expect(there).toEqual(here)

    return here
  }

  return { a, b, card, sync, read, steps, idOf, log, both, doneId: groups[2]?.id ?? '' }
}

describe('закрыли здесь, правили там (ADR 0296)', () => {
  it('шаг, которого закрывший не видел, открывает карточку: дописан и до закрытия, и после', async () => {
    const { a, b, card, sync, read, both } = await meetKit()
    const early = await card('Early', [{ text: 'Build', done: true }])
    const late = await card('Late', [{ text: 'Build', done: true }])

    sync()
    await b.make({ kind: 'subtask.create', cardId: early, items: [{ text: 'Call' }] })
    await a.apply({ kind: 'card.update', id: early, fields: { done: true } })
    await a.apply({ kind: 'card.update', id: late, fields: { done: true } })
    await b.make({ kind: 'subtask.create', cardId: late, items: [{ text: 'Call' }] })
    sync()

    expect(await both(async (kit) => (await read(kit, early))?.done)).toBe(false)
    expect(await both(async (kit) => (await read(kit, late))?.done)).toBe(false)
  })

  it('галочку сняли там до закрытия здесь - карточка открыта, шаг не отмечен', async () => {
    const { a, b, card, sync, read, steps, idOf, both } = await meetKit()
    const id = await card('Release', [{ text: 'Build', done: true }])

    sync()
    await b.apply({
      kind: 'subtask.update',
      id: await idOf(b, id, 'Build'),
      fields: { done: false },
    })
    await a.apply({ kind: 'card.update', id, fields: { done: true } })
    sync()

    expect(await both((kit) => steps(kit, id))).toEqual(['- Build'])
    expect(await both(async (kit) => (await read(kit, id))?.done)).toBe(false)
  })

  it('закрытая карточка приехала раньше своих галочек - остаётся закрытой', async () => {
    const { a, b, card, sync, read } = await meetKit()
    const id = await card('Release', [{ text: 'Build' }])

    sync()
    await a.apply({ kind: 'card.update', id, fields: { done: true }, finish: true })

    // Пачка принесла одну карточку, подзадача ещё в пути.
    b.book.absorb(
      a.book
        .outgoing()
        .filter((one) => one.id === id)
        .map(({ id: recordId, text }) => ({ id: recordId, rev: 99, text })),
    )
    expect((await read(b, id))?.done).toBe(true)
    sync()
    expect((await read(b, id))?.done).toBe(true)
  })

  it('первая сверка после запуска открывает такую карточку сама, не дожидаясь чужой перемены', async () => {
    const { a, b, card, sync } = await meetKit()
    const id = await card('Release', [])

    sync()
    await b.make({ kind: 'subtask.create', cardId: id, items: [{ text: 'Call' }] })
    await a.apply({ kind: 'card.update', id, fields: { done: true } })

    const started = await trackerKit({ book: await bookIn(), waitForSync: true })

    kits.push(started)
    for (const { book } of [a, b])
      started.book.absorb(
        book.records().map((one) => ({
          id: one.id,
          rev: 1,
          text: JSON.stringify({ k: one.kind, f: one.fields }),
        })),
      )

    expect(started.book.get(id)?.fields.done?.[0]).toBe(true)
    started.service.markSynced()
    expect(started.book.get(id)?.fields.done?.[0]).toBe(false)
  })

  it('галочка прошлого круга в новом не стоит - поставлена до закрытия круга или после', async () => {
    const { a, b, card, sync, steps, idOf, both } = await meetKit()
    const id = await card('Weekly', [{ text: 'Collect' }, { text: 'Send' }], {
      due: on('2026-12-28'),
      repeat: { every: 1, unit: 'week', weekdays: [], start: '', fromDone: false },
    })
    const tick = async (text: string) =>
      b.apply({
        kind: 'subtask.update',
        id: await idOf(b, id, text),
        fields: { done: true },
      })

    sync()
    await tick('Collect')
    await a.apply({ kind: 'card.update', id, fields: { done: true }, finish: true })
    await tick('Send')
    sync()

    expect(await both((kit) => steps(kit, id))).toEqual(['- Collect', '- Send'])
    // В новом круге - отмечаются, хотя в записи галочка уже стояла.
    await tick('Collect')
    sync()
    expect(await both((kit) => steps(kit, id))).toEqual(['x Collect', '- Send'])
  })
})

describe('удалили и вернули (ADR 0296)', () => {
  it('прежняя версия IDE удалила карточку и вернула - подзадачи на месте', async () => {
    const { a, b, card, sync, steps, both } = await meetKit()
    const id = await card('Release', [{ text: 'Build' }, { text: 'Ship' }])

    sync()
    // Она знает карточку и комментарии, а подзадач - нет.
    a.book.write(id, { deleted: true })
    sync()
    expect(await steps(b, id)).toBeUndefined()
    a.book.write(id, { deleted: false })
    sync()
    expect(await both((kit) => steps(kit, id))).toEqual(['- Build', '- Ship'])
  })

  it('удалили здесь, а там позже дописали шаг - карточка возвращается целиком, с логом', async () => {
    const { a, b, card, sync, steps, log, both } = await meetKit()
    const id = await card('Release', [{ text: 'Build' }])

    await a.make({ kind: 'comment.create', cardId: id, text: 'image built' })

    const early = await a.make({ kind: 'comment.create', cardId: id, text: 'typo' })

    await a.apply({ kind: 'comment.delete', id: early })
    sync()
    await a.apply({ kind: 'card.delete', id })
    await b.make({ kind: 'subtask.create', cardId: id, items: [{ text: 'Ship' }] })
    sync()

    expect(await both((kit) => steps(kit, id))).toEqual(['- Build', '- Ship'])
    expect(await both((kit) => log(kit, id))).toEqual(['image built'])
  })
})

describe('превратили здесь, правили там (ADR 0296)', () => {
  it('карточка стала подзадачей: дописанное и отмеченное в ней там - в новой карточке, раньше или позже', async () => {
    const { a, b, card, sync, read, steps, idOf, log, both } = await meetKit()
    const into = await card('Release', [])
    const id = await card('Relay', [{ text: 'Check' }], { due: on('2026-12-30') })

    sync()
    await b.make({ kind: 'subtask.create', cardId: id, items: [{ text: 'Before' }] })
    await b.make({ kind: 'comment.create', cardId: id, text: 'note' })
    await a.apply({ kind: 'card.absorb', id, intoId: into })
    await b.apply({
      kind: 'subtask.update',
      id: await idOf(b, id, 'Check'),
      fields: { done: true },
    })
    await b.make({ kind: 'subtask.create', cardId: id, items: [{ text: 'After' }] })
    await b.apply({ kind: 'card.update', id, fields: { title: 'Relay 2' } })
    sync()

    expect((await both((kit) => steps(kit, into)))?.sort()).toEqual([
      '- After',
      '- Before',
      '- Relay 2',
      'x Check',
    ])
    expect((await read(b, into))?.subtasks.every((one) => one.due?.date === '2026-12-30')).toBe(
      true,
    )
    expect(await both((kit) => log(kit, into))).toEqual(['note'])
    expect(await both((kit) => read(kit, id))).toBeUndefined()
  })

  it('удаление приехало раньше переехавших детей - они не пропадают', async () => {
    const { a, b, card, sync, steps, log, both } = await meetKit()
    const into = await card('Release', [])
    const id = await card('Relay', [{ text: 'Check' }])

    await a.make({ kind: 'comment.create', cardId: id, text: 'note' })
    sync()
    await a.apply({ kind: 'card.absorb', id, intoId: into })
    b.book.absorb(
      a.book
        .outgoing()
        .filter((one) => one.id === id)
        .map(({ id: recordId, text }) => ({ id: recordId, rev: 99, text })),
    )
    sync()

    expect(await both((kit) => steps(kit, into))).toEqual(['- Relay', '- Check'])
    expect(await both((kit) => log(kit, into))).toEqual(['note'])
  })

  it('подзадача стала карточкой: галочка, имя и «ждём», поправленные в ней там, - на карточке', async () => {
    const { a, b, card, sync, read, idOf, both, doneId } = await meetKit()
    const id = await card('Release', [{ text: 'Ship', waits: 'Nathan' }, { text: 'Tell' }])
    const [ship, tell] = [await idOf(a, id, 'Ship'), await idOf(a, id, 'Tell')]

    sync()

    const born = await a.make({ kind: 'subtask.extract', id: ship })
    const told = await a.make({ kind: 'subtask.extract', id: tell })

    await b.apply({ kind: 'subtask.update', id: ship, fields: { text: 'Ship it', waits: '' } })
    await b.apply({ kind: 'subtask.update', id: tell, fields: { done: true } })
    sync()

    expect(await both((kit) => read(kit, born))).toMatchObject({
      title: 'Ship it',
      done: false,
      blocked: false,
      obstacles: [{ text: 'Nathan', done: true }],
    })
    expect((await both((kit) => read(kit, told)))?.done).toBe(true)
    expect(
      (await a.service.board(PLACE)).lists[0]?.groups.find((one) => one.id === doneId)?.tasks[0]
        ?.id,
    ).toBe(told)

    // Правка новой карточки после этого прежней не перебивается.
    await a.apply({ kind: 'card.update', id: born, fields: { title: 'Ship tomorrow' } })
    sync()
    expect((await both((kit) => read(kit, born)))?.title).toBe('Ship tomorrow')
  })

  it('встречно превратили друг в друга - одна остаётся карточкой, ничего не пропало', async () => {
    const { a, b, card, sync, read, both } = await meetKit()
    const one = await card('One', [{ text: 'a' }])
    const two = await card('Two', [{ text: 'b' }])

    sync()
    await a.apply({ kind: 'card.absorb', id: one, intoId: two })
    await b.apply({ kind: 'card.absorb', id: two, intoId: one })
    sync()

    const [left, gone] = one < two ? [one, two] : [two, one]

    expect(await both((kit) => read(kit, gone))).toBeUndefined()
    expect(
      (await both((kit) => read(kit, left)))?.subtasks.map((step) => step.text).sort(),
    ).toEqual(['a', 'b', left === one ? 'Two' : 'One'].sort())
  })
})
