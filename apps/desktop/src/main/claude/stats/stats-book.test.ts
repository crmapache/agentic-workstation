import { it, expect, describe } from 'vitest'

import { emptyDay, foldDays, decodeDay, encodeDay } from './day-record'
import { editLines, isTestPath, writtenLines } from './edit-lines'
import { MinuteSet } from './minute-set'
import { dayOf, emptyBook, decodeBook, encodeBook, daysTogether, recordTokens } from './stats-book'

describe('минуты дня', () => {
  it('минута - одна, сколько её ни отмечай; часы дня - из тех же битов', () => {
    const minutes = MinuteSet.empty()

    minutes.mark(9 * 60 + 5)
    minutes.mark(9 * 60 + 5)
    minutes.mark(9 * 60 + 6)
    minutes.mark(23 * 60 + 59)
    minutes.mark(24 * 60)

    expect(minutes.count()).toBe(3)
    expect(minutes.hours()[9]).toBe(2)
    expect(minutes.hours()[23]).toBe(1)
    expect(MinuteSet.decode(minutes.encode()).count()).toBe(3)
    expect(MinuteSet.empty().encode()).toBe('')
  })

  it('два проекта в одну минуту - одна минута, а не две', () => {
    const left = MinuteSet.empty()
    const right = MinuteSet.empty()

    left.mark(600)
    left.mark(601)
    right.mark(601)
    right.mark(602)

    expect(left.union(right).count()).toBe(3)
  })
})

describe('день книги', () => {
  it('день двух проектов: счётчики складываются, отметки - по большему, минуты объединяются', () => {
    const left = emptyDay()
    const right = emptyDay()

    left.turns = 3
    right.turns = 4
    left.biggestEdit = 120
    right.biggestEdit = 80
    left.tools = { Read: 2 }
    right.tools = { Read: 1, Bash: 5 }
    left.minutes.mark(10)
    right.minutes.mark(10)
    left.ranOutWindows.add('a:5h:1')
    right.ranOutWindows.add('a:5h:1')

    const folded = foldDays(left, right)

    expect(folded.turns).toBe(7)
    expect(folded.biggestEdit).toBe(120)
    expect(folded.tools).toEqual({ Read: 3, Bash: 5 })
    expect(folded.minutes.count()).toBe(1)
    expect(folded.ranOutWindows.size).toBe(1)
    // Свёртка - новая запись: прочитать через неё и записать в книгу нельзя.
    expect(left.turns).toBe(3)
  })

  it('день переживает файл; подпись в угловых скобках - не модель', () => {
    const day = emptyDay()

    day.edits = 2
    day.cost = 0.5
    day.files.add('abc')
    day.minutes.mark(42)
    day.models = { Opus: 3 }

    const read = decodeDay({ ...encodeDay(day), models: { Opus: 3, '<synthetic>': 1 } })

    expect(read.edits).toBe(2)
    expect(read.cost).toBe(0.5)
    expect([...read.files]).toEqual(['abc'])
    expect(read.minutes.count()).toBe(1)
    expect(read.models).toEqual({ Opus: 3 })
    expect(decodeDay('мусор').turns).toBe(0)
  })
})

describe('книга', () => {
  it('дни машины - все проекты, свёрнутые по дате, по порядку дат', () => {
    const book = emptyBook()

    dayOf(book, 'p-a', 'alpha', '2026-10-02').turns = 2
    dayOf(book, 'p-b', 'beta', '2026-10-02').turns = 5
    dayOf(book, 'p-b', 'beta', '2026-10-01').turns = 1

    const days = daysTogether(book)

    expect([...days.keys()]).toEqual(['2026-10-01', '2026-10-02'])
    expect(days.get('2026-10-02')?.turns).toBe(7)
  })

  it('чтение токенов - каждый час по большему: часть не заменяет целое', () => {
    const home = { hours: new Map([[100, 500]]), readAt: 0 }

    recordTokens(
      home,
      new Map([
        [100, 200],
        [101, 50],
      ]),
      7,
    )

    expect([...home.hours]).toEqual([
      [100, 500],
      [101, 50],
    ])
    expect(home.readAt).toBe(7)
  })

  it('книга переживает файл; не объект - не книга', () => {
    const book = emptyBook()

    book.since = 1000
    book.rulesVersion = 1
    book.earned.set('quarter', new Map([[1, 5]]))
    book.tokens.set('h-x', { hours: new Map([[10, 99]]), readAt: 3 })
    dayOf(book, 'p-a', 'alpha', '2026-10-02').prompts = 4

    const read = decodeBook(JSON.parse(JSON.stringify(encodeBook(book))))

    expect(read?.since).toBe(1000)
    expect(read?.earned.get('quarter')?.get(1)).toBe(5)
    expect(read?.tokens.get('h-x')?.hours.get(10)).toBe(99)
    expect(read?.projects.get('p-a')?.days.get('2026-10-02')?.prompts).toBe(4)
    expect(decodeBook([])).toBeNull()
  })
})

describe('строки правки', () => {
  it('как значок ленты: общие голова и хвост отрезаются', () => {
    expect(editLines('a\nb\nc', 'a\nB\nc')).toEqual({ added: 1, removed: 1 })
    expect(editLines('a\nc', 'a\nb\nb2\nc')).toEqual({ added: 2, removed: 0 })
    expect(writtenLines('one\ntwo\n')).toBe(2)
    expect(writtenLines('')).toBe(0)
  })

  it('тест - по имени файла или папке, на разных языках', () => {
    expect(isTestPath('/p/src/app.test.ts')).toBe(true)
    expect(isTestPath('/p/tests/helpers.py')).toBe(true)
    expect(isTestPath('/p/pkg/thing_test.go')).toBe(true)
    expect(isTestPath('/p/src/contest.ts')).toBe(false)
  })
})
