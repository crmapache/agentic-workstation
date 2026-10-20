import { it, expect, describe } from 'vitest'

import type { RunNote, RunStep, ScenarioRun } from '@shared/claude-scenario-runs'

import { hubTone, runTone, runMarks } from './scenarios-runs.utils'
import { runWorked, stepWorked, timelineOf } from './scenarios-timeline.utils'

const step = (key: string, state: RunStep['state'], extra: Partial<RunStep> = {}): RunStep =>
  ({
    key,
    stageId: key.split(':')[0],
    cardId: key.split(':')[1],
    pass: 1,
    title: key,
    state,
    startedAt: 0,
    finishedAt: 0,
    rested: 0,
    ...extra,
  }) as RunStep

const note = (stepKey: string, at: number, who: RunNote['who'] = ''): RunNote => ({
  at,
  stepKey,
  text: `said ${at}`,
  who,
  deliveredAt: 0,
  relayed: '',
})

const run = (steps: RunStep[], notes: RunNote[] = []): ScenarioRun =>
  ({
    snapshot: {
      stages: [
        { id: 'a', title: 'A', repeat: 2, untilDone: true, cards: [] },
        {
          id: 'b',
          title: 'B',
          repeat: 1,
          untilDone: false,
          each: { name: 'item', description: '' },
          cards: [],
        },
      ],
    },
    steps,
    notes,
  }) as unknown as ScenarioRun

describe('timeline', () => {
  it('puts the opening words above everything and each note under its card', () => {
    const rows = timelineOf(
      run(
        [step('a:x:1', 'done'), step('b:y:1', 'waiting')],
        [note('', 1), note('a:x:1', 2), note('b:list', 3)],
      ),
    )

    expect(rows.map((row) => row.kind)).toEqual([
      'note',
      'stage',
      'step',
      'note',
      'stage',
      'note',
      'step',
    ])
  })

  it('says where each stage stands and how long a finished one took', () => {
    const rows = timelineOf(
      run([
        step('a:x:1', 'done', { startedAt: 10, finishedAt: 70, rested: 20 }),
        step('b:y:1', 'running', { startedAt: 80 }),
      ]),
    )
    const stages = rows.flatMap((row) => (row.kind === 'stage' ? [row] : []))

    expect(stages.map((row) => row.standing)).toEqual(['done', 'here'])
    expect(stages[0]?.took).toBe(40)
    expect(stages[1]?.items).toBeNull()
  })

  it('counts work only: no idle gap, no rest, no rest still going', () => {
    const clock = { startedAt: 0, finishedAt: 0, idle: 100, rested: 50, restingSince: 900 }

    expect(runWorked(clock, 1000)).toBe(750)
    expect(
      stepWorked({ startedAt: 500, finishedAt: 0, rested: 0 }, 1000, {
        restingSince: 900,
        finishedAt: 0,
      }),
    ).toBe(400)
  })
})

describe('run tones and marks', () => {
  it('greys a stop and a pause, keeps a pause over a question lit', () => {
    expect(runTone({ state: 'stopped' })).toBe('idle')
    expect(runTone({ state: 'paused', asking: 'rm?' })).toBe('attention')
    expect(hubTone([{ state: 'running' }, { state: 'blocked' }] as never)).toBe('attention')
  })

  it('marks runs of one scenario by their answer, and by the clock when the answers are the same', () => {
    const marks = runMarks([
      { id: '1', scenarioId: 's', inputs: { t: 'A' }, startedAt: 0 },
      { id: '2', scenarioId: 's', inputs: { t: 'B' }, startedAt: 0 },
      { id: '3', scenarioId: 'o', inputs: { t: 'C' }, startedAt: 0 },
    ])

    expect(marks).toEqual({ '1': 'A', '2': 'B', '3': '' })
  })
})
