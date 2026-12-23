import { it, expect, describe } from 'vitest'

import type { TrackerCard, TrackerBoard } from '@shared/tracker'

import {
  boardSpots,
  chosenRefs,
  candidatesOf,
  spotByNumber,
  withObstacle,
  waitOptionsOf,
  obstacleTextOf,
} from './WaitsForField.utils'

const card = (id: string, number: number, blockedBy: string[] = []): TrackerCard => ({
  id,
  number,
  title: `Task ${id}`,
  subtitle: '',
  description: '',
  due: null,
  repeat: null,
  priority: 4,
  doing: false,
  done: false,
  doneAt: null,
  scenario: null,
  autoRun: false,
  autoRunFailure: null,
  autoRunSent: false,
  run: null,
  lock: null,
  blockedBy,
  obstacles: [],
  blockers: [],
  blocked: false,
  unblocks: [],
  comments: 0,
  checks: { open: 0, next: null },
})

/** Доска: b ждёт a, c ждёт b - кругом не дать замкнуть. Группа g1 - a, b; g2 - c, d. */
const BOARD: TrackerBoard = {
  projectPath: '/p',
  archived: [],
  projects: [
    {
      id: 'p',
      title: 'P',
      description: '',
      flows: [
        {
          id: 'f',
          title: 'F',
          subtitle: '',
          groups: [
            {
              id: 'g1',
              title: 'G1',
              subtitle: '',
              day: null,
              tasks: [card('a', 1), card('b', 2, ['a'])],
            },
            {
              id: 'g2',
              title: 'G2',
              subtitle: '',
              day: null,
              tasks: [card('c', 13, ['b']), card('d', 4)],
            },
          ],
        },
      ],
    },
  ],
}

const ids = (spots: ReturnType<typeof boardSpots>) => spots.map((one) => one.card.id)

describe('кого можно ждать (ADR 0230)', () => {
  const spots = boardSpots(BOARD)

  it('все карточки доски, кроме самой, выбранных и тех, кто ждёт её по цепочке', () => {
    expect(ids(candidatesOf(spots, 'a', [], '', 30))).toEqual(['d'])
    expect(ids(candidatesOf(spots, 'c', ['a'], '', 30))).toEqual(['b', 'd'])
    expect(ids(candidatesOf(spots, null, [], '', 30))).toEqual(['a', 'b', 'c', 'd'])
  })

  it('по номеру с решёткой и без, по словам заголовка; потолок', () => {
    expect(ids(candidatesOf(spots, 'd', [], '#13', 30))).toEqual(['c'])
    expect(ids(candidatesOf(spots, 'd', [], '1', 30))).toEqual(['a', 'c'])
    expect(ids(candidatesOf(spots, 'd', [], 'TASK B', 30))).toEqual(['b'])
    expect(ids(candidatesOf(spots, 'd', [], '', 2))).toEqual(['a', 'b'])
  })

  it('выбранные: сохранённые - как их назвал главный процесс, новые - с доски, пропавшие - id', () => {
    const saved = { id: 'a', number: 1, title: 'Task a', done: true }

    expect(chosenRefs(['a', 'd', 'gone'], spots, [saved])).toEqual([
      saved,
      { id: 'd', number: 4, title: 'Task d', done: false },
      { id: 'gone', number: null, title: 'gone', done: false },
    ])
  })
})

describe('чего ещё можно ждать - словами (ADR 0274)', () => {
  const spots = boardSpots(BOARD)

  it('номер - поиск карточки, остальное - обстоятельство одной строкой', () => {
    expect(obstacleTextOf('  ответ\n Кори ')).toBe('ответ Кори')
    expect(obstacleTextOf('2 подписи')).toBe('2 подписи')
    expect(['', '  ', '#', '#13', '13'].map(obstacleTextOf)).toEqual([null, null, null, null, null])
    expect(spotByNumber(spots, '#13')?.card.id).toBe('c')
    expect(spotByNumber(spots, '1')?.card.id).toBe('a')
    expect(spotByNumber(spots, 'Task a')).toBeNull()
    expect(spotByNumber(spots, '77')).toBeNull()
  })

  it('первым вариантом - набранное, за ним похожие карточки; у номера - одни карточки', () => {
    const shown = (query: string) =>
      waitOptionsOf(query, candidatesOf(spots, null, [], query, 30)).map((one) =>
        one.kind === 'text' ? `«${one.text}»` : one.card.id,
      )

    expect(shown('task b')).toEqual(['«task b»', 'b'])
    expect(shown('ответ Кори')).toEqual(['«ответ Кори»'])
    expect(shown('#13')).toEqual(['c'])
    expect(shown('')).toEqual(['a', 'b', 'c', 'd'])
  })

  it('то же обстоятельство второй раз не встаёт, а случившееся снова ждём; потолок держится', () => {
    const one = { id: 'o', text: 'ответ', done: true }

    expect(withObstacle([one], 'ответ', 'new')).toEqual([{ ...one, done: false }])
    expect(withObstacle([one], 'релиз', 'new')).toEqual([
      one,
      { id: 'new', text: 'релиз', done: false },
    ])

    const full = Array.from({ length: 20 }, (_, index) => ({
      id: `${index}`,
      text: `${index}`,
      done: false,
    }))

    expect(withObstacle(full, 'ещё', 'new')).toEqual(full)
  })
})
