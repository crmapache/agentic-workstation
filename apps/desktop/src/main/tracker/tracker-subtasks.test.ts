import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerOp, TrackerCard } from '@shared/tracker'
import type { TrackerSubtaskDraft } from '@shared/tracker-subtasks'

import { JsonFile } from '../storage/json-file'
import { TrackerBook } from './tracker-book'
import type { StoredTracker } from './tracker-book'
import { PLACE, trackerKit } from './tracker-test-kit'

type Kit = Awaited<ReturnType<typeof trackerKit>>

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

const on = (date: string, time: string | null = null) => ({ date, time })

const cardsIn = async (kit: Kit): Promise<TrackerCard[]> =>
  (await kit.service.board(PLACE)).lists.flatMap((list) =>
    list.groups.flatMap((group) => group.tasks),
  )

/** Доска с недельным листом, канбаном и карточкой в нём. */
const boardKit = async (now?: () => number) => {
  const kit = await trackerKit(now ? { now } : {})

  kits.push(kit)

  const weekId = await kit.make({ kind: 'list.create', title: 'Weeks', template: 'week' })
  const boardId = await kit.make({ kind: 'list.create', title: 'Board', template: 'board' })
  const [todo = '', , doneId = ''] =
    (await kit.service.board(PLACE)).lists
      .find((one) => one.id === boardId)
      ?.groups.map((one) => one.id) ?? []
  const card = (
    title: string,
    subtasks: TrackerSubtaskDraft[],
    fields: Record<string, unknown> = {},
    groupId = todo,
  ) => kit.make({ kind: 'card.create', groupId, fields: { title, ...fields }, subtasks })
  const read = async (id: string) => {
    const found = (await cardsIn(kit)).find((one) => one.id === id)

    if (!found) throw new Error('карточки нет на доске')

    return found
  }
  const steps = async (id: string) =>
    (await read(id)).subtasks.map((one) => `${one.done ? 'x' : '-'} ${one.text}`)
  const idOf = async (cardId: string, text: string) =>
    (await read(cardId)).subtasks.find((one) => one.text === text)?.id ?? ''
  const dayOf = async (id: string) =>
    (await kit.service.board(PLACE)).lists
      .find((one) => one.id === weekId)
      ?.groups.find((group) => group.tasks.some((one) => one.id === id))?.day
  const refusal = async (op: TrackerOp) => {
    const outcome = await kit.service.apply(PLACE, op)

    return outcome.ok ? null : outcome.code
  }

  return { ...kit, weekId, todo, doneId, card, read, steps, idOf, dayOf, refusal }
}

describe('подзадачи карточки (ADR 0296)', () => {
  it('карточка встаёт сразу с подзадачами; правка одной не трогает остальных', async () => {
    const { card, steps, idOf, apply, read } = await boardKit()
    const id = await card('Release', [{ text: 'Build' }, { text: 'Ship', waits: 'ревью Nathan' }])
    const ship = await idOf(id, 'Ship')

    await apply({ kind: 'subtask.update', id: await idOf(id, 'Build'), fields: { done: true } })
    await apply({ kind: 'subtask.update', id: ship, fields: { due: on('2026-12-30') } })
    await apply({
      kind: 'subtask.create',
      cardId: id,
      beforeId: ship,
      items: [{ text: ' Check\n the build ' }, { text: 'Notes' }],
    })

    expect(await steps(id)).toEqual(['x Build', '- Check the build', '- Notes', '- Ship'])
    expect((await read(id)).subtasks[3]).toEqual({
      id: ship,
      text: 'Ship',
      done: false,
      due: on('2026-12-30'),
      waits: 'ревью Nathan',
    })

    await apply({ kind: 'subtask.move', id: ship, beforeId: null })
    await apply({ kind: 'subtask.move', id: await idOf(id, 'Notes'), beforeId: null })
    expect(await steps(id)).toEqual(['x Build', '- Check the build', '- Ship', '- Notes'])
  })

  it('пачка с кривой подзадачей не встаёт вовсе; пустая, длинная и лишняя - отказ', async () => {
    const { card, steps, refusal } = await boardKit()
    const id = await card('Release', [{ text: 'Build' }])
    const add = (items: TrackerSubtaskDraft[]) =>
      refusal({ kind: 'subtask.create', cardId: id, items })

    expect(await add([{ text: 'ok' }, { text: '  ' }])).toBe('badSubtask')
    expect(await add([{ text: 'x'.repeat(201) }])).toBe('tooLong')
    expect(await add([{ text: 'a', due: on('2026-02-30') }])).toBe('badDue')
    expect(await add(Array.from({ length: 50 }, () => ({ text: 'a' })))).toBe('badSubtask')
    expect(await add([])).toBe('badSubtask')
    expect(await steps(id)).toEqual(['- Build'])
    expect(await refusal({ kind: 'subtask.update', id, fields: { done: true } })).toBe('notFound')
  })

  it('с неотмеченными карточка не закрывается: ни галочкой, ни переносом; finish закрывает вместе с ними', async () => {
    const { card, read, steps, refusal, apply, service, doneId, todo } = await boardKit()
    const id = await card('Release', [{ text: 'Build' }, { text: 'Ship', waits: 'Nathan' }])
    const close: TrackerOp = { kind: 'card.update', id, fields: { done: true } }
    const move: TrackerOp = { kind: 'card.move', id, groupId: doneId, beforeId: null }

    expect(await refusal(close)).toBe('openSubtasks')
    expect(await refusal(move)).toBe('openSubtasks')
    expect((await read(id)).done).toBe(false)

    await apply({ ...move, finish: true })
    expect((await read(id)).done).toBe(true)
    expect(await steps(id)).toEqual(['x Build', 'x Ship'])

    // Снятая галочка подзадачи открывает карточку и возвращает её из колонки сделанного.
    const [first] = (await read(id)).subtasks

    await apply({ kind: 'subtask.update', id: first!.id, fields: { done: false } })
    expect((await read(id)).done).toBe(false)
    expect((await service.board(PLACE)).lists[1]?.groups[0]?.id).toBe(todo)
    expect((await service.board(PLACE)).lists[1]?.groups[0]?.tasks.map((one) => one.id)).toEqual([
      id,
    ])
    expect(
      await refusal({
        kind: 'card.create',
        groupId: doneId,
        fields: { title: 'x' },
        subtasks: [{ text: 'a' }],
      }),
    ).toBe('openSubtasks')
  })

  it('ждут все неотмеченные - карточка заблокирована; хоть одну можно делать - открыта', async () => {
    const { card, read, idOf, apply, refusal } = await boardKit()
    const id = await card('Release', [{ text: 'Build' }, { text: 'Ship', waits: 'Nathan' }])

    expect((await read(id)).blocked).toBe(false)

    await apply({ kind: 'subtask.update', id: await idOf(id, 'Build'), fields: { done: true } })
    expect((await read(id)).blocked).toBe(true)
    expect(await refusal({ kind: 'card.update', id, fields: { doing: true } })).toBe('blocked')

    await apply({ kind: 'subtask.update', id: await idOf(id, 'Ship'), fields: { waits: '' } })
    expect((await read(id)).blocked).toBe(false)
    await apply({ kind: 'card.update', id, fields: { doing: true } })
  })

  it('обстоятельство держит всю карточку, и finish его не обходит', async () => {
    const { card, refusal } = await boardKit()
    const id = await card('Move', [{ text: 'Copy' }], {
      obstacles: [{ id: '', text: 'Access', done: false }],
    })

    expect(await refusal({ kind: 'card.update', id, fields: { done: true }, finish: true })).toBe(
      'blocked',
    )
  })

  it('удаление возвращает «Undo», а удалённая карточка уносит и возвращает подзадачи', async () => {
    const { card, steps, idOf, apply, book, read } = await boardKit()
    const id = await card('Release', [{ text: 'Build' }, { text: 'Ship' }])
    const { removed } = await apply({ kind: 'subtask.delete', id: await idOf(id, 'Build') })

    expect(await steps(id)).toEqual(['- Ship'])
    await apply({ kind: 'undelete', ids: removed })
    expect(await steps(id)).toEqual(['- Build', '- Ship'])

    // Вернулась неотмеченная - закрытая тем временем карточка снова открыта.
    const last = await apply({ kind: 'subtask.delete', id: await idOf(id, 'Ship') })

    await apply({ kind: 'card.update', id, fields: { done: true }, finish: true })
    await apply({ kind: 'undelete', ids: last.removed })
    expect(await read(id)).toMatchObject({ done: false })
    expect(await steps(id)).toEqual(['x Build', '- Ship'])
    await apply({ kind: 'subtask.update', id: await idOf(id, 'Build'), fields: { done: false } })

    const gone = await apply({ kind: 'card.delete', id })

    // Подзадачи под удалённой карточкой не помечаются: вернёт её и тот, кто о них не знает.
    expect(gone.removed).toEqual([id])
    expect(book.records().filter((one) => one.kind === 'subtask')).toHaveLength(2)
    await apply({ kind: 'undelete', ids: gone.removed })
    expect(await steps(id)).toEqual(['- Build', '- Ship'])
  })
})

describe('карточка с подзадачами на недельном листе (ADR 0296)', () => {
  it('идёт за ближайшей неотмеченной и встаёт в день последней; срок остаётся своим', async () => {
    const { card, dayOf, idOf, apply, read, weekId, service } = await boardKit()
    const id = await card(
      'Report',
      [
        { text: 'Send', due: on('2026-12-28') },
        { text: 'Merge', due: on('2026-12-30'), waits: 'Nathan' },
        { text: 'Notes' },
      ],
      { due: on('2027-01-01') },
      weekId,
    )
    const other = await card('Other', [], { due: on('2026-12-30') }, weekId)

    expect(await dayOf(id)).toBe('2026-12-28')
    await apply({ kind: 'subtask.update', id: await idOf(id, 'Send'), fields: { done: true } })
    expect(await dayOf(id)).toBe('2026-12-30')
    expect((await read(id)).due).toEqual(on('2027-01-01'))

    const day = (await service.board(PLACE)).lists[0]?.groups.find(
      (one) => one.day === '2026-12-30',
    )

    expect(day?.tasks.map((one) => one.id)).toEqual([other, id])
    await apply({ kind: 'subtask.update', id: await idOf(id, 'Merge'), fields: { done: true } })
    expect(await dayOf(id)).toBe('2027-01-01')
  })

  it('перенос меняет дни того, из-за чего она стояла; в «No date» - снимает все', async () => {
    const { card, dayOf, apply, read, weekId } = await boardKit()
    const id = await card(
      'Report',
      [
        { text: 'Send', due: on('2026-12-28', '10:00') },
        { text: 'Merge', due: on('2026-12-29') },
        { text: 'Notes' },
      ],
      { due: on('2027-01-01') },
      weekId,
    )
    const move = (day: string) =>
      apply({ kind: 'card.move', id, groupId: `${weekId}_${day}`, beforeId: null })

    await move('2026-12-31')
    expect(await dayOf(id)).toBe('2026-12-31')
    expect((await read(id)).subtasks.map((one) => one.due)).toEqual([
      on('2026-12-31', '10:00'),
      on('2026-12-31'),
      null,
    ])
    expect((await read(id)).due).toEqual(on('2027-01-01'))

    await move('none')
    expect(await dayOf(id)).toBeNull()
    expect(await read(id)).toMatchObject({ due: null, day: null })
  })

  it('поиск находит карточку по подзадаче и по дню, где она стоит', async () => {
    const { card, service, weekId } = await boardKit()
    const id = await card(
      'Report',
      [{ text: 'Merge', due: on('2026-12-30'), waits: 'ревью Nathan' }],
      {},
      weekId,
    )

    expect((await service.search(PLACE, 'nathan')).hits).toEqual([
      { cardId: id, snippet: { place: 'subtask', text: 'Merge - ревью Nathan' } },
    ])
    expect((await service.search(PLACE, 'dec 30')).hits).toHaveLength(1)
  })
})

describe('повтор карточки с подзадачами (ADR 0103, 0296)', () => {
  it('новый круг: галочки сняты, дни сдвинуты со сроком, «ждём» остаётся; «Undo» возвращает как было', async () => {
    const { card, steps, read, apply, refusal, idOf } = await boardKit(() =>
      new Date(2026, 11, 28, 12).getTime(),
    )
    const id = await card(
      'Weekly report',
      [
        { text: 'Collect', due: on('2026-12-27') },
        { text: 'Send', waits: 'цифры от Kory' },
      ],
      {
        due: on('2026-12-28'),
        repeat: { every: 1, unit: 'week', weekdays: [], start: '', fromDone: false },
      },
    )

    expect(await refusal({ kind: 'card.update', id, fields: { done: true } })).toBe('openSubtasks')
    await apply({ kind: 'subtask.update', id: await idOf(id, 'Collect'), fields: { done: true } })
    const before = (await read(id)).subtasks
    const { repeated } = await apply({
      kind: 'card.update',
      id,
      fields: { done: true },
      finish: true,
    })

    expect(repeated?.due).toEqual(on('2027-01-04'))
    expect(await steps(id)).toEqual(['- Collect', '- Send'])
    expect((await read(id)).subtasks.map((one) => [one.due, one.waits])).toEqual([
      [on('2027-01-03'), ''],
      [null, 'цифры от Kory'],
    ])

    for (const op of repeated?.undo ?? []) await apply(op)
    expect((await read(id)).subtasks).toEqual(before)
    expect((await read(id)).due).toEqual(on('2026-12-28'))
  })
})

describe('подзадача ↔ карточка (ADR 0296)', () => {
  it('подзадача становится карточкой: день - сроком, «ждём» - обстоятельством, и стоит она среди ждущих', async () => {
    const { card, steps, idOf, make, read, service } = await boardKit()
    const id = await card('Release', [
      { text: 'Build' },
      { text: 'Ship', due: on('2026-12-30'), waits: 'Nathan' },
    ])
    const after = await card('Next', [])
    const born = await make({ kind: 'subtask.extract', id: await idOf(id, 'Ship') })
    const column = (await service.board(PLACE)).lists[1]?.groups[0]

    expect(column?.tasks.map((one) => one.id)).toEqual([id, after, born])
    expect(await steps(id)).toEqual(['- Build'])
    expect(await read(born)).toMatchObject({
      title: 'Ship',
      due: on('2026-12-30'),
      blocked: true,
      obstacles: [{ text: 'Nathan', done: false }],
    })
  })

  it('на недельном листе новая карточка остаётся в дне: берёт срок своей', async () => {
    const { card, idOf, make, dayOf, weekId } = await boardKit()
    const id = await card('Release', [{ text: 'Build' }], { due: on('2026-12-30') }, weekId)

    expect(await dayOf(await make({ kind: 'subtask.extract', id: await idOf(id, 'Build') }))).toBe(
      '2026-12-30',
    )
  })

  it('карточка входит в другую: срок, ожидания, свои подзадачи, описание и лог - с ней; кто ждал её, ждёт ту', async () => {
    const { card, read, apply, service, make } = await boardKit()
    const into = await card('Release', [{ text: 'Build' }])
    const access = await card('Access', [])
    const step = await card(
      'Ship the relay',
      [{ text: 'Check pairing' }, { text: 'Old', done: true, due: on('2026-12-20') }],
      {
        subtitle: 'relay',
        description: 'Old image stays',
        due: on('2026-12-30'),
        blockedBy: [access, into],
        obstacles: [{ id: '', text: 'Window', done: false }],
      },
    )
    const later = await card('Announce', [], { blockedBy: [step] })

    await make({ kind: 'comment.create', cardId: step, text: 'image built' })
    await apply({ kind: 'card.absorb', id: step, intoId: into })

    const { subtasks } = await read(into)

    expect(subtasks.map((one) => [one.text, one.done, one.due?.date ?? null, one.waits])).toEqual([
      ['Build', false, null, ''],
      ['Ship the relay', false, '2026-12-30', `#${(await read(access)).number} Access, Window`],
      ['Check pairing', false, '2026-12-30', ''],
      ['Old', true, '2026-12-20', ''],
    ])
    expect((await service.comments(PLACE, into))?.map((one) => one.text).sort()).toEqual([
      'From #3 Ship the relay:\n\nrelay\n\nOld image stays',
      'image built',
    ])
    expect((await read(later)).blockedBy).toEqual([into])
    await expect(read(step)).rejects.toThrow()
  })

  it('сама в себя, с повтором, со сценарием - отказ; длинному заголовку дают текст короче', async () => {
    const { card, refusal, apply, steps, service } = await boardKit()
    const into = await card('Release', [])
    const long = await card('x'.repeat(250), [])
    const bound = await card('Run', [], {
      scenario: { scenarioId: 'fix', scope: 'project', provider: null, inputs: {} },
    })
    const weekly = await card('Weekly', [], {
      due: on('2026-12-28'),
      repeat: { every: 1, unit: 'week', weekdays: [], start: '', fromDone: false },
    })
    const absorb = (id: string) => refusal({ kind: 'card.absorb', id, intoId: into })

    expect(await absorb(into)).toBe('notSubtask')
    expect(await absorb(bound)).toBe('notSubtask')
    expect(await absorb(weekly)).toBe('notSubtask')
    expect(await absorb(long)).toBe('tooLong')
    await apply({ kind: 'card.absorb', id: long, intoId: into, text: 'Short' })
    expect(await steps(into)).toEqual(['- Short'])
    // Полный заголовок остаётся в логе.
    expect((await service.comments(PLACE, into))?.map((one) => one.text)).toEqual([
      `From #2 ${'x'.repeat(250)}`,
    ])
  })

  it('случившееся и не влезшее в «ждём» уходит в лог, а не пропадает', async () => {
    const { card, read, apply, service } = await boardKit()
    const into = await card('Release', [])
    const wait = (text: string, done = false) => ({ id: '', text, done })
    const step = await card('Relay', [], {
      obstacles: [wait('Access', true), wait('a'.repeat(200)), wait('b'.repeat(200))],
    })

    await apply({ kind: 'card.absorb', id: step, intoId: into })
    expect((await read(into)).subtasks[0]?.waits).toHaveLength(300)
    expect((await service.comments(PLACE, into))?.map((one) => one.text)).toEqual([
      `From #2 Relay:\n\nWaited for:\n- [x] Access\n- [ ] ${'a'.repeat(200)}\n- [ ] ${'b'.repeat(200)}`,
    ])
  })

  it('«ждём» отмеченной подзадачи - случившимся обстоятельством', async () => {
    const { card, idOf, make, read } = await boardKit()
    const id = await card('Release', [{ text: 'Ship', waits: 'Nathan', done: true }])

    expect(
      await read(await make({ kind: 'subtask.extract', id: await idOf(id, 'Ship') })),
    ).toMatchObject({ done: true, obstacles: [{ text: 'Nathan', done: true }] })
  })

  it('открытая подзадача карточки в колонке сделанного становится открытой карточкой там, где работают', async () => {
    const { card, idOf, make, apply, read, todo, service } = await boardKit()
    const id = await card('Release', [{ text: 'Ship', waits: 'Nathan' }])

    // Колонку сделали колонкой сделанного вместе с открытой карточкой в ней.
    await apply({ kind: 'group.update', id: todo, done: true })

    const born = await make({ kind: 'subtask.extract', id: await idOf(id, 'Ship') })
    const place = (await service.board(PLACE)).lists[1]?.groups.find((group) =>
      group.tasks.some((one) => one.id === born),
    )

    expect((await read(born)).done).toBe(false)
    expect(place?.done).toBe(false)
  })
})

describe('подзадачи на двух компьютерах (ADR 0102, 0296)', () => {
  /** Что из одной книги уехало бы в облако - в другую. */
  const carry = (from: Pick<Kit, 'book'>, to: Pick<Kit, 'book'>) =>
    to.book.absorb(from.book.outgoing().map(({ id, text }) => ({ id, rev: 1, text })))

  it('галочка здесь и новый день той же подзадачи там не затирают друг друга', async () => {
    const here = await boardKit()
    const id = await here.card('Release', [{ text: 'Build' }])
    const there = await trackerKit()

    kits.push(there)
    carry(here, there)

    const step = await here.idOf(id, 'Build')

    here.book.write(step, { done: true })
    there.book.write(step, { due: on('2026-12-30') })
    carry(there, here)
    carry(here, there)

    for (const { book } of [here, there])
      expect(book.get(step)?.fields).toMatchObject({
        done: [true, expect.anything()],
        due: [on('2026-12-30'), expect.anything()],
      })
  })

  it('файл прежней версии IDE забирает аккаунт с начала: подзадачи, мимо которых она прошла, приедут', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'aw-tracker-kinds-')), 'tracker.json')
    const load = () => TrackerBook.load(new JsonFile<StoredTracker>(path))

    await writeFile(path, JSON.stringify({ version: 1, node: 'aaaaaaaa', cursor: 57, records: {} }))

    const book = await load()

    expect(book.cursor).toBe(0)
    expect(book.isWhole).toBe(true)
    book.cursor = 60
    await book.flush()
    expect(JSON.parse(await readFile(path, 'utf8'))).toMatchObject({ cursor: 60 })
    expect((await load()).cursor).toBe(60)
  })
})
