import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerBook } from './tracker-book'
import { healFollowUps } from './tracker-follow-ups'
import { healOrphans } from './tracker-heal'
import { refOf, flagOf, textOf, isAlive } from './tracker-records'
import { mergeTwinSpaces } from './tracker-spaces'
import { PLACE, bookIn, trackerKit } from './tracker-test-kit'
import { TrackerTree } from './tracker-tree'

/**
 * Перевод досок в листы (ADR 0289), когда у аккаунта два компьютера и один ещё на прежней версии
 * IDE. Правило одно на все случаи: живая карточка видна на доске, и сама собой не удаляется.
 */

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

/** Часы общие: чья правка позже, решает порядок строк теста. */
let clock = Date.UTC(2026, 11, 20)
const now = () => (clock += 1000)

/** Прежняя версия IDE: книга с её слушателями, доску пишет записями с потоками. */
const oldComputer = async () => {
  const book = await bookIn(now)
  let rank = 10
  const next = () => (rank += 1).toString(36).padStart(4, '1')

  book.markWhole()
  book.onChange((change) => {
    if (change === 'remote') {
      mergeTwinSpaces(book)
      healOrphans(book)
    }

    healFollowUps(book)
  })

  return {
    book,
    space: () =>
      book.create('space', {
        key: 'folder:app',
        remote: '',
        home: false,
        folder: 'app',
        name: 'app',
      }),
    project: (space: string, title: string) =>
      book.create('project', { space, title, description: '', rank: next(), archivedAt: null }),
    flow: (project: string, title: string, subtitle = '') =>
      book.create('flow', { project, title, subtitle, rank: next() }),
    group: (flow: string, title: string, fields: Record<string, unknown> = {}) =>
      book.create('group', { flow, title, subtitle: '', day: null, rank: next(), ...fields }),
    card: (group: string, title: string, fields: Record<string, unknown> = {}) =>
      book.create('card', { group, title, rank: next(), done: false, ...fields }),
  }
}

type Pushed = Parameters<TrackerBook['absorb']>[0]

const recordsOf = (book: TrackerBook): Pushed =>
  book.records().map((record) => ({
    id: record.id,
    rev: 1,
    text: JSON.stringify({ k: record.kind, f: record.fields }),
  }))

/** Пачками, как их режет облако: порядок - как записи лежат в книге. */
const send = (from: TrackerBook, to: TrackerBook, size = Number.POSITIVE_INFINITY) => {
  const records = recordsOf(from)

  for (let at = 0; at < records.length; at += size) to.absorb(records.slice(at, at + size))
}

const meet = (a: TrackerBook, b: TrackerBook) => {
  send(a, b)
  send(b, a)
  send(a, b)
}

const opened = async (book: TrackerBook) => {
  const kit = await trackerKit({ book, now })

  kits.push(kit)

  return kit
}

const aliveCards = (book: TrackerBook) =>
  book
    .records()
    .filter((record) => record.kind === 'card' && isAlive(record))
    .map((record) => textOf(record, 'title'))
    .sort()

type Kit = Awaited<ReturnType<typeof opened>>

/** Карточки, которые видно на доске: лист и колонка - через заголовок. */
const shown = async ({ service }: Kit) =>
  (await service.board(PLACE)).lists.flatMap((list) =>
    list.groups.flatMap((group) => group.tasks.map((task) => task.title)),
  )

const expectAllShown = async (kit: Kit, titles: string[]) => {
  expect(aliveCards(kit.book)).toEqual([...titles].sort())
  expect((await shown(kit)).sort()).toEqual([...titles].sort())
}

/** Две машины с одной доской; вторая остаётся на прежней версии, пока её не откроют. */
const pair = async () => {
  const a = await oldComputer()
  const b = await oldComputer()

  return { a, b }
}

describe('перевод досок и второй компьютер на прежней версии (ADR 0289)', () => {
  it('доска приезжает пачками - прежняя версия не удаляет карточки', async () => {
    const { a, b } = await pair()
    const project = a.project(a.space(), 'Main')
    const board = a.flow(project, 'Работа')
    const week = a.flow(project, '21 Dec - 27 Dec')
    const column = a.group(board, 'Идеи')
    const monday = a.group(week, 'Понедельник, 21 декабря')
    const titles = Array.from({ length: 60 }, (_, index) => `K${index}`)

    titles.forEach((title, index) => a.card(index % 2 ? column : monday, title))
    // Колонки правили позже карточек.
    a.book.write(column, { title: 'Идеи и планы' })
    a.book.write(monday, { day: '2026-12-21' })
    send(a.book, b.book)

    const kit = await opened(a.book)

    for (const size of [1, 7, 50]) {
      send(a.book, b.book, size)
      expect(aliveCards(b.book)).toHaveLength(60)
    }

    meet(a.book, b.book)
    await expectAllShown(kit, titles)
    await expectAllShown(await opened(b.book), titles)
  })

  it.each(['сначала старый', 'сначала новый'])(
    'карточка, положенная без связи в колонку, которую потом правили, не пропадает: %s',
    async (order) => {
      const { a, b } = await pair()
      const project = a.project(a.space(), 'Main')
      const week = a.flow(project, '21 Dec - 27 Dec')
      const monday = a.group(week, 'Понедельник, 21 декабря')

      const tuesday = a.group(week, 'Вторник, 22 декабря')

      const moved = a.card(tuesday, 'Перенесённая')

      send(a.book, b.book)
      b.card(monday, 'Новая')
      b.book.write(moved, { group: monday })
      a.book.write(monday, { title: 'Понедельник, 21 декабря', subtitle: 'Планёрка' })

      const kit = await opened(a.book)

      if (order === 'сначала старый') meet(b.book, a.book)
      else meet(a.book, b.book)

      await expectAllShown(kit, ['Новая', 'Перенесённая'])
    },
  )

  it('новое в старых колонках лист забирает к себе, какой бы колонка ни была', async () => {
    const { a, b } = await pair()
    const project = a.project(a.space(), 'Main')
    const week = a.flow(project, '21 Dec - 27 Dec')
    const monday = a.group(week, 'Понедельник, 21 декабря')

    a.group(week, 'Вторник, 22 декабря')

    const backlog = a.group(week, 'Backlog')
    const board = a.flow(project, 'Онбординг')

    a.card(monday, 'M')

    const removed = a.card(backlog, 'Удалённая')

    a.card(a.group(board, 'Программы'), 'P')
    send(a.book, b.book)
    b.book.write(removed, { deleted: true })
    send(b.book, a.book)

    const kit = await opened(a.book)

    // Прежняя версия без связи: новое в колонку не-дня, «Undo» удаления и колонка-дата у канбана.
    b.card(backlog, 'В бэклог')
    b.book.write(removed, { deleted: false })
    b.card(b.group(board, 'December 28'), 'К дате')
    meet(b.book, a.book)

    await expectAllShown(kit, ['M', 'P', 'В бэклог', 'Удалённая', 'К дате'])
    await expectAllShown(await opened(b.book), ['M', 'P', 'В бэклог', 'Удалённая', 'К дате'])
  })

  it('поток, приехавший раньше своих колонок, ждёт их', async () => {
    const { a, b } = await pair()
    const project = a.project(a.space(), 'Main')

    send(a.book, b.book)

    const kit = await opened(a.book)
    const week = b.flow(project, '21 Dec - 27 Dec')

    send(b.book, a.book)
    b.card(b.group(week, 'Понедельник, 21 декабря'), 'M')
    send(b.book, a.book)

    await expectAllShown(kit, ['M'])
    expect((await kit.service.board(PLACE)).lists.map((list) => list.template)).toEqual(['week'])
  })

  it('первый забор оборвался - доска не переводится, пока не приедет целиком', async () => {
    const { a } = await pair()
    const week = a.flow(a.project(a.space(), 'Main'), '21 Dec - 27 Dec')

    a.group(week, 'Разное')
    a.card(a.group(week, 'Понедельник, 21 декабря'), 'M')
    a.group(week, 'Вторник, 22 декабря')

    const fresh = await bookIn(now)
    const records = recordsOf(a.book)

    fresh.absorb(records.slice(0, 4))

    const kit = await trackerKit({ book: fresh, now, waitForSync: true })

    kits.push(kit)
    fresh.absorb(records)
    expect((await kit.service.board(PLACE)).lists[0]?.groups).toEqual([])

    kit.service.markSynced()
    await expectAllShown(kit, ['M'])
    expect((await kit.service.board(PLACE)).lists.map((list) => list.template)).toEqual(['week'])
  })

  it('устаревшая копия перевела доску иначе - листы сходятся, всё видно', async () => {
    for (let round = 0; round < 12; round += 1) {
      const { a, b } = await pair()
      const project = a.project(a.space(), 'Main')
      const board = a.flow(project, 'Онбординг')

      a.card(a.group(board, 'Программы'), 'P')
      send(a.book, b.book)
      a.card(a.group(a.flow(project, '21 Dec - 27 Dec'), 'Понедельник, 21 декабря'), 'M')

      const here = await opened(a.book)
      const there = await opened(b.book)

      meet(a.book, b.book)
      meet(b.book, a.book)

      for (const kit of [here, there]) {
        await expectAllShown(kit, ['M', 'P'])

        const { lists } = await kit.service.board(PLACE)

        expect(lists.map((list) => [list.template, list.title])).toEqual([
          ['week', 'Main'],
          ['board', 'Онбординг'],
        ])
      }
    }
  })

  it('неделя прежней версии после удалённого недельного листа - в новый лист', async () => {
    const { a, b } = await pair()
    const project = a.project(a.space(), 'Main')

    a.card(a.group(a.flow(project, 'Работа'), 'Идеи'), 'P')
    send(a.book, b.book)

    const kit = await opened(a.book)

    const first = b.flow(project, '21 Dec - 27 Dec')

    b.card(b.group(first, 'Понедельник, 21 декабря'), 'M')
    send(b.book, a.book)

    const week = (await kit.service.board(PLACE)).lists.find((list) => list.template === 'week')

    await kit.apply({ kind: 'list.archive', id: week?.id ?? '' })
    await kit.apply({ kind: 'list.purge', id: week?.id ?? '' })
    b.card(b.group(b.flow(project, '28 Dec - 3 Jan'), 'Среда, 30 декабря'), 'W')
    send(b.book, a.book)

    await expectAllShown(kit, ['P', 'W'])
  })

  it('архивный проект переводится, когда его вернут, и возвращается целиком', async () => {
    const a = await oldComputer()
    const project = a.project(a.space(), 'Main')

    a.card(a.group(a.flow(project, 'Один'), 'A'), 'A1')
    a.card(a.group(a.flow(project, 'Два'), 'B'), 'B1')
    a.book.write(project, { archivedAt: now() })

    const kit = await opened(a.book)

    expect((await kit.service.board(PLACE)).archived.map((one) => one.title)).toEqual(['Main'])

    await kit.apply({ kind: 'list.restore', id: project })
    await expectAllShown(kit, ['A1', 'B1'])
    expect((await kit.service.board(PLACE)).lists.map((list) => list.title)).toEqual([
      'Main',
      'Два',
    ])
  })

  it('удалённый в новой версии лист забирает с собой и старые потоки', async () => {
    const a = await oldComputer()
    const project = a.project(a.space(), 'Main')
    const week = a.flow(project, '21 Dec - 27 Dec')

    a.card(a.group(week, 'Понедельник, 21 декабря'), 'M')

    const kit = await opened(a.book)

    await kit.apply({ kind: 'list.archive', id: project })
    await kit.apply({ kind: 'list.purge', id: project })

    expect(flagOf(a.book.get(week)!, 'deleted')).toBe(true)
    expect(aliveCards(a.book)).toEqual([])
    expect(new TrackerTree(a.book.records()).busySpaces()).toBe(0)
  })
})

describe('перевод досок не теряет слов и не запускает работу (ADR 0289)', () => {
  it('название колонки, которой больше нет, и подзаголовки недели остаются', async () => {
    const a = await oldComputer()
    const project = a.project(a.space(), 'Main')
    const first = a.flow(project, '14 Dec - 20 Dec', 'Неделя 14-20 декабря')
    const week = a.flow(project, '21 Dec - 27 Dec', 'Goal: ship v2')
    const waiting = a.group(week, 'Waiting for Kori')

    a.group(first, 'Понедельник, 14 декабря')
    a.group(week, 'Понедельник, 21 декабря', { subtitle: 'Focus day' })
    a.group(week, 'Вторник, 22 декабря')

    const plain = a.card(waiting, 'Пустая')
    const busy = a.card(waiting, 'Со словами', {
      subtitle: 'Своё',
      description: 'Текст',
      due: { date: '2026-12-22', time: null },
    })
    const { service, book } = await opened(a.book)
    const words = (id: string) => {
      const record = book.get(id)!

      return [textOf(record, 'subtitle'), textOf(record, 'description')]
    }

    expect(words(plain)).toEqual(['Waiting for Kori', ''])
    expect(words(busy)).toEqual(['Своё', 'Текст\n\nColumn: Waiting for Kori'])
    expect((await service.board(PLACE)).lists[0]?.description).toBe(
      '21 Dec - 27 Dec: Goal: ship v2\nMon, Dec 21: Focus day',
    )
  })

  it('сценарию карточки перевод срока не ставит, а скрытый повтор не оживляет', async () => {
    const a = await oldComputer()
    const monday = a.group(
      a.flow(a.project(a.space(), 'Main'), '14 Dec - 20 Dec'),
      'Понедельник, 14 декабря',
    )
    const scenario = { scenarioId: 'fix', scope: 'project', provider: null, inputs: {} }
    const bound = a.card(monday, 'Сценарий', { due: null, scenario })
    const ran = a.card(monday, 'Уже сделан', { due: null, scenario, done: true })
    const daily = a.card(monday, 'Повтор', { due: null, repeat: { every: 1, unit: 'day' } })
    const { book } = await opened(a.book)
    const field = (id: string, name: string) => book.get(id)?.fields[name]?.[0]

    expect([field(bound, 'due'), field(bound, 'subtitle')]).toEqual([
      null,
      'Понедельник, 14 декабря',
    ])
    expect(field(ran, 'due')).toEqual({ date: '2026-12-14', time: null })
    expect([field(daily, 'due'), field(daily, 'repeat')]).toEqual([
      { date: '2026-12-14', time: null },
      null,
    ])
  })

  it('колонкой сделанного становится только та, что так и называется', async () => {
    const a = await oldComputer()
    const project = a.project(a.space(), 'Main')
    const columns = ['Готово к ревью', 'Closed beta', 'Закрытие сделок']

    for (const title of columns) a.group(a.flow(project, title), title)
    a.group(a.flow(project, 'Последний'), '✅ Готово')

    const { service } = await opened(a.book)
    const { lists } = await service.board(PLACE)

    expect(
      lists.flatMap((list) => list.groups.filter((one) => one.done).map((one) => one.title)),
    ).toEqual(['✅ Готово'])
  })

  it('колонка с доски, оставленной на этом компьютере, уходит в облако с доской аккаунта', async () => {
    const a = await oldComputer()
    const project = a.project(a.space(), 'Main')
    const column = a.group(a.flow(project, 'Работа'), 'Идеи')
    const { book } = await opened(a.book)

    expect(refOf(book.get(column)!, 'from')).not.toBeNull()
    book.switchAccount('acc', () => true)

    const space = book.create('space', {
      key: 'k',
      remote: '',
      home: false,
      folder: 'b',
      name: 'b',
    })
    const list = book.create('project', { space, title: 'B', template: 'board', rank: 'm' })

    book.write(column, { flow: list })
    expect(book.isLocal(column)).toBe(false)
  })
})
