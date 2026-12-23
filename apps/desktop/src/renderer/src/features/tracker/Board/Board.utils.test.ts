import { it, expect, describe } from 'vitest'

import type { TrackerCard, TrackerProject } from '@shared/tracker'

import { neighboursOf } from '../tracker.utils'
import { opOf, stepPlace, chatChipOf, isSamePlace } from './Board.utils'

const card = (id: string): TrackerCard => ({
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
  scenario: null,
  autoRun: false,
  autoRunFailure: null,
  autoRunSent: false,
  run: null,
  lock: null,
  blockedBy: [],
  obstacles: [],
  blockers: [],
  blocked: false,
  unblocks: [],
  comments: 0,
  checks: { open: 0, next: null },
})

/** Доска: два потока, в первом две группы; в группе g1 задачи a, a1, a2 и b, в g2 - c. */
const PROJECT: TrackerProject = {
  id: 'p',
  title: 'P',
  description: '',
  flows: [
    {
      id: 'f1',
      title: 'F1',
      subtitle: '',
      groups: [
        {
          id: 'g1',
          title: 'G1',
          subtitle: '',
          day: null,
          tasks: [card('a'), card('a1'), card('a2'), card('b')],
        },
        {
          id: 'g2',
          title: 'G2',
          subtitle: '',
          day: null,
          tasks: [card('c')],
        },
      ],
    },
    { id: 'f2', title: 'F2', subtitle: '', groups: [] },
  ],
}

const near = neighboursOf(PROJECT)

describe('своё место', () => {
  it('бросок на своё же место ничего не меняет', () => {
    expect(
      isSamePlace({ kind: 'card', id: 'a' }, { kind: 'card', groupId: 'g1', beforeId: 'a1' }, near),
    ).toBe(true)
    expect(
      isSamePlace({ kind: 'card', id: 'b' }, { kind: 'card', groupId: 'g2', beforeId: null }, near),
    ).toBe(false)
    expect(
      isSamePlace(
        { kind: 'group', id: 'g2' },
        { kind: 'group', flowId: 'f2', beforeId: null },
        near,
      ),
    ).toBe(false)
  })
})

describe('шаг клавишами и меню', () => {
  it('карточка, группа и поток двигаются на шаг; у края - некуда', () => {
    expect(stepPlace(PROJECT, { kind: 'card', id: 'a' }, 1)).toMatchObject({ beforeId: 'a2' })
    expect(stepPlace(PROJECT, { kind: 'card', id: 'a' }, -1)).toBeNull()
    expect(stepPlace(PROJECT, { kind: 'card', id: 'a2' }, -1)).toEqual({
      kind: 'card',
      groupId: 'g1',
      beforeId: 'a1',
    })
    expect(stepPlace(PROJECT, { kind: 'group', id: 'g2' }, -1)).toEqual({
      kind: 'group',
      flowId: 'f1',
      beforeId: 'g1',
    })
    expect(stepPlace(PROJECT, { kind: 'flow', id: 'f2' }, 1)).toBeNull()
  })

  it('правка броска', () => {
    expect(opOf('p', { kind: 'flow', id: 'f2' }, { kind: 'flow', beforeId: 'f1' })).toEqual({
      kind: 'flow.move',
      id: 'f2',
      projectId: 'p',
      beforeId: 'f1',
    })
  })
})

describe('бросок в чат (ADR 0127, 0230)', () => {
  it('карточка - чипом карточки, группа - чипом группы со всеми задачами, поток и чужой id - ничем', () => {
    expect(chatChipOf(PROJECT, 'b')).toMatchObject({ kind: 'card', value: 'b' })
    expect(chatChipOf(PROJECT, 'g1')).toEqual({
      kind: 'group',
      value: 'g1',
      text: [
        'G1 · 4 tasks',
        'a - to do - aw://tracker/card/a',
        'a1 - to do - aw://tracker/card/a1',
        'a2 - to do - aw://tracker/card/a2',
        'b - to do - aw://tracker/card/b',
      ].join('\n'),
    })
    expect(chatChipOf(PROJECT, 'f1')).toBeNull()
    expect(chatChipOf(PROJECT, 'gone')).toBeNull()
  })
})
