import { it, expect, describe } from 'vitest'

import type { QueueItem, ScenarioQueue } from '@shared/scenario-queues'
import type { RunSummary } from '@shared/scenario-runs'

import { itemRunOf, itemStopOf, stepToneOf, queueTotals } from './QueueCard.utils'

const item = (patch: Partial<QueueItem>): QueueItem => ({
  id: 'a',
  scenarioId: 's',
  scope: 'project',
  scenarioName: 'S',
  inputs: {},
  provider: 'claude',
  addedAt: 0,
  runId: '',
  state: 'waiting',
  refusal: null,
  ...patch,
})

const run = (id: string) => ({ id }) as RunSummary

describe('the run a queue row shows its readings of', () => {
  const history = [run('r1'), run('r2')]
  const live = run('live')

  it('takes the live summary for the running row and the history one for a finished row', () => {
    expect(itemRunOf(item({ state: 'running', runId: 'r1' }), live, history)).toBe(live)
    expect(itemRunOf(item({ state: 'done', runId: 'r2' }), live, history)).toBe(history[1])
    expect(itemRunOf(item({ state: 'stopped', runId: 'r1' }), live, history)).toBe(history[0])
  })

  it('gives nothing to a row that never ran or whose run is gone from history', () => {
    expect(itemRunOf(item({}), live, history)).toBeUndefined()
    expect(itemRunOf(item({ state: 'skipped' }), live, history)).toBeUndefined()
    expect(itemRunOf(item({ state: 'done', runId: 'gone' }), live, history)).toBeUndefined()
  })
})

const summary = (patch: Partial<RunSummary>) =>
  ({
    id: 'r',
    state: 'done',
    startedAt: 1_000,
    finishedAt: 61_000,
    idle: 0,
    rested: 0,
    restingSince: 0,
    tokens: 0,
    cost: 0,
    asking: '',
    ...patch,
  }) as RunSummary

describe('the totals in a queue header', () => {
  it('counts done scenarios without placeholders and sums every run it can see', () => {
    const queue = {
      items: [
        item({ id: '1', state: 'done', runId: 'r1' }),
        item({ id: '2', state: 'running', runId: 'live' }),
        item({ id: '3' }),
        item({ id: '4', placeholder: true, state: 'skipped' }),
      ],
    } as ScenarioQueue
    const history = [summary({ id: 'r1', tokens: 2_000, cost: 1.5 })]
    const live = summary({ id: 'live', state: 'running', finishedAt: 0, tokens: 500, cost: 0.25 })

    expect(queueTotals(queue, live, history, 31_000)).toEqual({
      done: 1,
      total: 3,
      worked: 60_000 + 30_000,
      tokens: 2_500,
      cost: 1.75,
    })
  })
})

describe('a queue row on the progress strip and the rail', () => {
  it('takes the tone of its state, and of its live run while it runs', () => {
    expect(stepToneOf(item({ state: 'done' }), undefined)).toBe('success')
    expect(stepToneOf(item({ state: 'failed' }), undefined)).toBe('danger')
    expect(stepToneOf(item({ state: 'stopped' }), undefined)).toBe('neutral')
    expect(stepToneOf(item({}), undefined)).toBe('rest')
    expect(stepToneOf(item({ state: 'running' }), summary({ state: 'running' }))).toBe('warning')
    expect(stepToneOf(item({ state: 'running' }), summary({ state: 'paused' }))).toBe('neutral')
    expect(stepToneOf(item({ state: 'running' }), summary({ state: 'blocked' }))).toBe('accent')
  })

  it('marks the row the queue stands on, but keeps a tick or a cross as they are', () => {
    expect(itemStopOf(item({ state: 'done' }), undefined, false)).toEqual({
      look: 'done',
      here: undefined,
    })
    expect(itemStopOf(item({ state: 'stopped' }), undefined, true)).toEqual({
      look: 'stopped',
      here: undefined,
    })
    expect(itemStopOf(item({}), undefined, true)).toEqual({ look: 'ahead', here: 'paused' })
    expect(itemStopOf(item({}), undefined, false)).toEqual({ look: 'ahead', here: undefined })
    expect(itemStopOf(item({ state: 'failed' }), undefined, true)).toEqual({
      look: 'failed',
      here: undefined,
    })
    expect(itemStopOf(item({ placeholder: true }), undefined, false)).toEqual({
      look: 'skipped',
      here: undefined,
    })
    expect(itemStopOf(item({ state: 'running' }), summary({ state: 'running' }), true)).toEqual({
      look: 'open',
      here: 'working',
    })
  })
})
