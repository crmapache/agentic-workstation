import { it, expect, describe } from 'vitest'

import type { QueueItem } from '@shared/scenario-queues'
import type { RunSummary } from '@shared/scenario-runs'

import { itemRunOf } from './QueueCard.utils'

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
