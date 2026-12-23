import { it, expect, describe } from 'vitest'

import type { TrackerCard, TrackerBoard } from '@shared/tracker'

import { sendingOf, startQueueOf } from './SendModal.utils'

/** Карточка со сценарием; waits - кого ждёт: id - очередь, где та стоит (null - ни в какой). */
const card = (id: string, waits: Record<string, string | null> = {}): TrackerCard => ({
  id,
  number: null,
  title: id,
  subtitle: '',
  description: '',
  due: null,
  repeat: null,
  priority: 4,
  doing: false,
  done: false,
  doneAt: null,
  scenario: { scenarioId: 'fix', scope: 'project', provider: null, inputs: {} },
  autoRun: false,
  autoRunFailure: null,
  autoRunSent: false,
  run: null,
  lock: null,
  blockedBy: Object.keys(waits),
  obstacles: [],
  blockers: Object.entries(waits).map(([one, queueId]) => ({
    id: one,
    number: null,
    title: one,
    done: false,
    queueId,
  })),
  blocked: Object.keys(waits).length > 0,
  unblocks: [],
  comments: 0,
  checks: { open: 0, next: null },
})

const boardOf = (tasks: TrackerCard[]): TrackerBoard => ({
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
          groups: [{ id: 'g', title: 'G', subtitle: '', day: null, tasks }],
        },
      ],
    },
  ],
})

const QUEUES = ['q1', 'q2']

describe('очередь, на которой открывается окно отправки', () => {
  it('свободная карточка - новая очередь', () => {
    const board = boardOf([card('a')])

    expect(startQueueOf(board, { kind: 'card', cardId: 'a' }, QUEUES)).toBeNull()
  })

  it('ждущая - та, где стоит, кого она ждёт', () => {
    const board = boardOf([card('a', { build: 'q2' })])

    expect(startQueueOf(board, { kind: 'card', cardId: 'a' }, QUEUES)).toBe('q2')
    expect(sendingOf(board, { kind: 'card', cardId: 'a' }, 'q2').cards).toHaveLength(1)
  })

  it('группа: есть что запустить в новой - новая, все ждут - очередь той, кого ждут', () => {
    const group = { kind: 'group' as const, groupId: 'g' }

    expect(startQueueOf(boardOf([card('a', { x: 'q2' }), card('b')]), group, QUEUES)).toBeNull()
    expect(startQueueOf(boardOf([card('a', { x: 'q2' })]), group, QUEUES)).toBe('q2')
  })

  it('ни одна открытая очередь её не сделает - новая, и окно скажет, чего она ждёт', () => {
    const board = boardOf([card('a', { build: null }), card('b', { build: 'gone' })])

    expect(startQueueOf(board, { kind: 'card', cardId: 'a' }, QUEUES)).toBeNull()
    expect(startQueueOf(board, { kind: 'card', cardId: 'b' }, QUEUES)).toBeNull()
  })
})
