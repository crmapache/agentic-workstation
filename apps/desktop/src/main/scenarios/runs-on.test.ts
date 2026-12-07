import { it, expect, describe } from 'vitest'

import type { Scenario, ScenarioCard } from '@shared/scenarios'

import type { RunsOn } from './runs-on'
import { cardRunsOn, headRunsOn } from './runs-on'

const card = (id: string, model = '', effort = ''): ScenarioCard => ({
  id,
  title: id,
  prompt: 'do it',
  slots: [],
  dod: '',
  after: '',
  model,
  effort,
  permissionMode: '',
})

const scenarioOf = (head: RunsOn, ...cards: ScenarioCard[]): Scenario => ({
  version: 1,
  id: 's',
  name: 'S',
  createdAt: 0,
  updatedAt: 0,
  inputs: [],
  head: {
    briefing: '',
    provider: 'claude',
    ...head,
    permissionMode: 'default',
    onQuestion: 'head',
    retries: 1,
    onGiveUp: 'stop',
  },
  stages: [{ id: 'st', title: 'Stage', repeat: 1, untilDone: false, cards }],
  scope: 'project',
})

describe('what a scenario runs on', () => {
  it('gives a card the main thread values it leaves empty', () => {
    const scenario = scenarioOf({ model: 'opus[1m]', effort: 'max' })
    const defaults = { model: 'haiku', effort: 'low' }

    expect(headRunsOn(scenario, defaults)).toEqual({ model: 'opus[1m]', effort: 'max' })
    expect(cardRunsOn(card('intake'), scenario, defaults)).toEqual({
      model: 'opus[1m]',
      effort: 'max',
    })
    expect(cardRunsOn(card('review', '', 'xhigh'), scenario, defaults)).toEqual({
      model: 'opus[1m]',
      effort: 'xhigh',
    })
    expect(cardRunsOn(card('pr', 'sonnet', 'medium'), scenario, defaults)).toEqual({
      model: 'sonnet',
      effort: 'medium',
    })
  })

  it('takes what a new tab runs on where the scenario says nothing', () => {
    const scenario = scenarioOf({ model: '', effort: '' })
    const defaults = { model: 'sonnet', effort: 'high' }

    expect(headRunsOn(scenario, defaults)).toEqual(defaults)
    expect(cardRunsOn(card('a'), scenario, defaults)).toEqual(defaults)
    expect(cardRunsOn(card('a'), scenario, { model: '', effort: '' })).toEqual({
      model: '',
      effort: '',
    })
  })
})
