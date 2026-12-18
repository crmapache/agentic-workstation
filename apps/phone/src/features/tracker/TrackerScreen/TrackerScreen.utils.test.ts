import { it, expect, describe } from 'vitest'

import type {
  TrackerFlowWire,
  TrackerBoardWire,
  TrackerCardSummaryWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import { pickFlow, openInFlow, todayGroupOf } from './TrackerScreen.utils'

const card = (id: string, done = false): TrackerCardSummaryWire => ({
  id,
  number: null,
  title: id,
  subtitle: '',
  due: null,
  repeat: false,
  priority: 4,
  doing: false,
  done,
  blocked: false,
  waits: [],
  run: null,
})

const flow = (id: string, days: (string | null)[]): TrackerFlowWire => ({
  id,
  title: id,
  subtitle: '',
  groups: days.map((day, index) => ({
    id: `${id}-${index}`,
    title: `${index}`,
    subtitle: '',
    day,
    cards: [card(`${id}-${index}-a`), card(`${id}-${index}-b`, true)],
    hiddenDone: 0,
  })),
})

const board: TrackerBoardWire = {
  clock: '12h',
  projects: [
    {
      id: 'p1',
      title: 'Main',
      flows: [flow('regular', [null]), flow('week', ['2026-12-17', '2026-12-18'])],
    },
    { id: 'p2', title: 'Banks', flows: [flow('banks', [null, null])] },
  ],
}

describe('доска проекта на телефоне', () => {
  it('открывается поток с сегодняшней колонкой, выбранный раньше - важнее', () => {
    expect(pickFlow(board, '2026-12-18', undefined)?.flow.id).toBe('week')
    expect(pickFlow(board, '2026-12-25', undefined)?.flow.id).toBe('regular')
    expect(pickFlow(board, '2026-12-18', 'banks')?.project.id).toBe('p2')
    expect(pickFlow(board, '2026-12-18', 'gone')?.flow.id).toBe('week')
    expect(pickFlow({ projects: [], clock: '12h' }, '2026-12-18', undefined)).toBe(null)
  })

  it('у колонок без дня - поток, где открытая карточка со сроком на сегодня', () => {
    const due = flow('banks', [null])
    const [group] = due.groups

    if (group) group.cards = [{ ...card('x'), due: { date: '2026-12-25', time: null } }]

    const withDue: TrackerBoardWire = {
      clock: '12h',
      projects: [{ id: 'p1', title: 'Main', flows: [flow('regular', [null]), due] }],
    }

    expect(pickFlow(withDue, '2026-12-25', undefined)?.flow.id).toBe('banks')
    expect(pickFlow(withDue, '2026-12-24', undefined)?.flow.id).toBe('regular')
  })

  it('колонка «сегодня» - по дню, а без дня - где открытая карточка со сроком на сегодня', () => {
    const week = flow('week', ['2026-12-17', '2026-12-18'])

    expect(todayGroupOf(week, '2026-12-18')).toBe('week-1')

    const old = flow('old', [null, null])
    const [, second] = old.groups

    if (second) second.cards = [{ ...card('y'), due: { date: '2026-12-18', time: null } }]

    expect(todayGroupOf(old, '2026-12-18')).toBe('old-1')
    expect(todayGroupOf(old, '2026-12-19')).toBe(null)
  })

  it('на плашке потока - число открытых карточек', () => {
    expect(openInFlow(flow('week', [null, null]))).toBe(2)
  })
})
