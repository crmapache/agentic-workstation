import { it, expect, describe } from 'vitest'

import type { TrackerCard, TrackerBoard } from '@shared/tracker'

import { boardSpots, chosenRefs, candidatesOf } from './WaitsForField.utils'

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
