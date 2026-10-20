import { it, expect, describe } from 'vitest'

import type { ScenarioRun } from '@shared/claude-scenario-runs'
import type { Scenario } from '@shared/claude-scenarios'

import { factSlot, slotType, keepRecentRuns } from '../agent/facts'
import { runFact, scenariosFact, wholeScenario, PHONE_RUN_BUDGET } from './scenario-facts'

const scenario: Scenario = {
  version: 1,
  id: 's',
  name: 'S',
  createdAt: 0,
  updatedAt: 0,
  inputs: [],
  head: {
    briefing: 'long briefing',
    model: '',
    effort: '',
    permissionMode: 'default',
    onQuestion: 'head',
    retries: 2,
    onGiveUp: 'stop',
  },
  stages: [
    {
      id: 'st',
      title: 'Stage',
      repeat: 1,
      untilDone: false,
      cards: [
        {
          id: 'c',
          title: 'Card',
          prompt: 'secret prompt',
          slots: [],
          dod: 'dod',
          after: '',
          model: '',
          effort: '',
          permissionMode: '',
        },
      ],
    },
  ],
  scope: 'project',
}

const run = (said: string, prompt = 'p'): ScenarioRun =>
  ({
    id: 'r1',
    snapshot: scenario,
    inputs: { a: 'x'.repeat(500) },
    notes: [
      {
        at: 1,
        stepKey: '',
        text: 'note',
        who: 'person',
        deliveredAt: 0,
        relayed: '',
        tokens: [{ kind: 'text' }],
      },
    ],
    steps: [
      {
        key: 'st:c:1',
        said,
        prompt,
        summary: '',
        verdictReason: '',
        error: '',
        nudges: [],
        slots: {},
        handoff: 'h',
      },
    ],
  }) as unknown as ScenarioRun

describe('scenarios for the phone', () => {
  it('sends shelves without prose and answers cut short', () => {
    const fact = JSON.parse(
      scenariosFact({
        scenarios: [scenario],
        runs: [],
        schedules: [],
        schedulesUnread: false,
        queue: {
          waiting: [],
          runId: '',
          runName: '',
          raisedAt: 0,
          held: false,
          heldWhy: '',
          heldName: '',
        },
        queueUnread: false,
        canShare: true,
      }),
    ) as { scenarios: Scenario[] }

    expect(fact.scenarios[0]?.stages[0]?.cards[0]?.prompt).toBe('')
    expect(fact.scenarios[0]?.head.briefing).toBe('')
  })

  it('never sends the live words, and drops the words of a run over the budget', () => {
    const small = JSON.parse(runFact(run('typing'))) as { run: ScenarioRun }

    expect(small.run.steps[0]?.said).toBe('')
    expect(small.run.steps[0]?.handoff).toBe('')
    expect(small.run.inputs['a']).toHaveLength(120)
    expect(small.run.notes[0]).not.toHaveProperty('tokens')

    const huge = runFact({
      ...run('', ''),
      notes: Array.from({ length: 400 }, (_, at) => ({
        ...run('').notes[0],
        at,
        text: 'n'.repeat(400),
      })),
    } as ScenarioRun)

    expect(huge.length).toBeLessThanOrEqual(PHONE_RUN_BUDGET)
  })

  it('sends a whole scenario or none of it', () => {
    expect(JSON.parse(wholeScenario({ type: 'scenarioFetched' }, scenario))).toHaveProperty(
      'scenario',
    )

    const big = { ...scenario, head: { ...scenario.head, briefing: 'x'.repeat(60_000) } }

    expect(JSON.parse(wholeScenario({ type: 'scenarioFetched' }, big))).toEqual({
      type: 'scenarioFetched',
      tooBig: true,
    })
  })

  it('keeps a slot per run and forgets the oldest runs', () => {
    const slot = factSlot('scenarioRun', JSON.stringify({ type: 'scenarioRun', run: { id: 'r9' } }))
    const kept = new Map(Array.from({ length: 10 }, (_, at) => [`scenarioRun\u0000r${at}`, 'x']))

    expect(slot).toBe('scenarioRun\u0000r9')
    expect(slotType(slot)).toBe('scenarioRun')
    keepRecentRuns(kept)
    expect([...kept.keys()][0]).toBe('scenarioRun\u0000r2')
  })
})
