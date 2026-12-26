import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerBoard } from '@shared/tracker'

import type { TrackerBook } from './tracker-book'
import { PLACE, bookIn, trackerKit } from './tracker-test-kit'

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

const NOW = Date.UTC(2026, 11, 20)

/** Книга прежней версии IDE: записи с потоками, как их писал её трекер. */
const oldBook = async (space?: string) => {
  let clock = NOW
  const book = await bookIn(() => (clock += 1000))
  let rank = 10

  // Файл прежней версии с этого компьютера - целый.
  book.markWhole()

  const next = () => (rank += 1).toString(36)
  const spaceId =
    space ??
    book.create('space', { key: 'folder:app', remote: '', home: false, folder: 'app', name: 'app' })
  const project = (title: string) =>
    book.create('project', {
      space: spaceId,
      title,
      description: '',
      rank: next(),
      archivedAt: null,
    })
  const flow = (projectId: string, title: string, subtitle = '') =>
    book.create('flow', { project: projectId, title, subtitle, rank: next() })
  const group = (flowId: string, title: string, day: string | null = null) =>
    book.create('group', { flow: flowId, title, subtitle: '', day, rank: next() })
  const card = (groupId: string, title: string, fields: Record<string, unknown> = {}) =>
    book.create('card', { group: groupId, title, rank: next(), done: false, ...fields })

  return { book, spaceId, project, flow, group, card }
}

/** Трекер поверх книги: перевод идёт с его запуском. */
const opened = async (book: TrackerBook, waitForSync = false) => {
  const kit = await trackerKit({ book, now: () => NOW, waitForSync })

  kits.push(kit)

  return kit
}

const view = (board: TrackerBoard) =>
  board.lists.map((list) => [
    list.template,
    list.title,
    list.groups.map((group) => [group.title, group.tasks.map((task) => task.title)]),
  ])

const due = (date: string) => ({ due: { date, time: null } })

describe('доски прежних версий - в листы (ADR 0289)', () => {
  it('недели проекта сходятся в один недельный лист: и с днём колонки, и с днём в названии', async () => {
    const old = await oldBook()
    const main = old.project('Main')
    const first = old.flow(main, '14 Dec - 20 Dec')
    const second = old.flow(main, '21 Dec - 27 Dec')
    const friday = old.group(first, 'Пятница, 18 декабря')

    old.group(first, 'Суббота, 19 декабря')

    const thursday = old.group(second, 'Четверг, 24 декабря', '2026-12-24')

    old.card(friday, 'Со сроком', due('2026-12-18'))
    old.card(friday, 'Без срока')
    old.card(thursday, 'Другой срок', due('2026-12-25'))

    const { service } = await opened(old.book)

    expect(view(await service.board(PLACE))).toEqual([
      [
        'week',
        'Main',
        [
          ['Fri, Dec 18', ['Со сроком', 'Без срока']],
          ['Fri, Dec 25', ['Другой срок']],
        ],
      ],
    ])
  })

  it('остальные потоки - канбаны: первый на месте проекта без недель, прочие - рядом', async () => {
    const old = await oldBook()
    const inbox = old.project('Входящие')
    const cma = old.flow(inbox, 'CMA', 'Письма')
    const later = old.flow(inbox, 'Позже')
    const mine = old.group(cma, 'Ждёт меня')
    const closed = old.group(cma, 'Закрыты')

    old.card(mine, 'A')
    old.card(closed, 'B', { done: true })
    old.card(old.group(later, 'Идеи'), 'C')
    old.project('После')

    const { service } = await opened(old.book)
    const board = await service.board(PLACE)

    expect(view(board)).toEqual([
      [
        'board',
        'Входящие',
        [
          ['Ждёт меня', ['A']],
          ['Закрыты', ['B']],
        ],
      ],
      ['board', 'Позже', [['Идеи', ['C']]]],
      ['board', 'После', []],
    ])
    expect(board.lists[0]?.description).toBe('CMA: Письма')
    expect(board.lists[0]?.groups.map((group) => group.done)).toEqual([false, true])
  })

  it('недели и другой поток в одном проекте: недели - на месте проекта, поток - своим листом', async () => {
    const old = await oldBook()
    const project = old.project('Improving')
    const onboarding = old.flow(project, 'Онбординг')
    const week = old.flow(project, '21 Dec - 27 Dec')

    old.card(old.group(onboarding, 'Программы'), 'A')
    old.card(old.group(week, 'Понедельник, 21 декабря', '2026-12-21'), 'B')
    old.group(week, 'Вторник, 22 декабря', '2026-12-22')
    old.card(old.group(week, 'Разное'), 'C')

    const { service } = await opened(old.book)
    const board = await service.board(PLACE)

    expect(view(board)).toEqual([
      [
        'week',
        'Improving',
        [
          ['Mon, Dec 21', ['B']],
          ['No date', ['C']],
        ],
      ],
      ['board', 'Онбординг', [['Программы', ['A']]]],
    ])
    // Название колонки, которая не день, не пропало.
    expect(board.lists[0]?.groups[1]?.tasks[0]?.subtitle).toBe('Разное')
  })

  it('перевод уступает настоящей правке другого компьютера, сделанной раньше него', async () => {
    const old = await oldBook()
    const flow = old.flow(old.project('Main'), '21 Dec - 27 Dec')
    const monday = old.group(flow, 'Понедельник, 21 декабря', '2026-12-21')

    old.group(flow, 'Вторник, 22 декабря', '2026-12-22')

    const id = old.card(monday, 'A', due('2026-12-21'))
    const before = structuredClone(old.book.get(id))
    // Другой компьютер перенёс срок до того, как этот проснулся и перевёл свою старую копию.
    const moved = structuredClone(before)!

    moved.fields.due = [{ date: '2026-12-22', time: null }, old.book.clock.tick()]

    const { service, book } = await opened(old.book)

    book.absorb([{ id, rev: 1, text: JSON.stringify({ k: 'card', f: moved.fields }) }])

    expect(view(await service.board(PLACE))[0]?.[2]).toEqual([['Tue, Dec 22', ['A']]])
  })

  it('два компьютера переводят одну доску одинаково, второй раз переводить нечего', async () => {
    const old = await oldBook()
    const project = old.project('Improving')

    old.card(old.group(old.flow(project, 'Онбординг'), 'Программы'), 'A')
    old.card(old.group(old.flow(project, 'Неделя'), 'Понедельник, 21 декабря'), 'B')

    const pulled = old.book.records().map((record) => ({
      id: record.id,
      rev: 1,
      text: JSON.stringify({ k: record.kind, f: record.fields }),
    }))
    const twin = await bookIn(() => NOW + 99_000)

    twin.absorb(pulled)
    twin.markWhole()

    const here = await opened(old.book)
    const there = await opened(twin)
    const text = (book: TrackerBook) =>
      JSON.stringify(
        book
          .records()
          .filter((record) => record.kind !== 'card' || record.fields.number)
          .map(({ id, kind, fields }) => {
            const { number: _number, ...rest } = fields

            return [id, kind, Object.entries(rest).sort()]
          })
          .sort(),
      )

    expect(text(here.book)).toBe(text(there.book))

    const after = text(here.book)

    here.book.commit()
    expect(text(here.book)).toBe(after)
  })

  it('поток, который прежняя версия завела на другом компьютере, тоже станет листом - после сверки', async () => {
    const old = await oldBook()
    const project = old.project('Main')

    old.card(old.group(old.flow(project, '21 Dec - 27 Dec'), 'Понедельник, 21 декабря'), 'A')

    const { service, book } = await opened(old.book, true)
    const other = await oldBook(old.spaceId)
    const flow = other.flow(project, '28 Dec - 3 Jan')

    other.card(other.group(flow, 'Среда, 30 декабря'), 'B')
    book.absorb(
      other.book.records().map((record) => ({
        id: record.id,
        rev: 1,
        text: JSON.stringify({ k: record.kind, f: record.fields }),
      })),
    )

    // Посреди забора новое не переводится: колонки потока могли ещё не приехать.
    expect(view(await service.board(PLACE))[0]?.[2]).toEqual([['Mon, Dec 21', ['A']]])

    service.markSynced()

    expect(view(await service.board(PLACE))[0]?.[2]).toEqual([
      ['Mon, Dec 21', ['A']],
      ['Wed, Dec 30', ['B']],
    ])
  })
})
