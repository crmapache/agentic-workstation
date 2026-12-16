import { it, vi, expect, describe } from 'vitest'

import type { ScenarioSaveOutcome, ScenarioDraftOutcome } from '@shared/scenario-view'
import type { Scenario } from '@shared/scenarios'

import { scenarioWritings } from './scenario-writings'
import type { ScenarioWritingsHost } from './scenario-writings'

const DRAFTED = { id: '', name: 'Release check', scope: 'user' } as unknown as Scenario

/** Полка, чей черновик пишется, пока тест его не отпустит. */
const shelvesOf = (saved: ScenarioSaveOutcome = { ok: true, scenario: DRAFTED }) => {
  const answers: Array<(outcome: ScenarioDraftOutcome) => void> = []
  const shelves = {
    draft: vi.fn<ScenarioWritingsHost['shelves']['draft']>(
      () => new Promise((resolve) => answers.push(resolve)),
    ),
    cancelDraft: vi.fn<ScenarioWritingsHost['shelves']['cancelDraft']>(),
    save: vi.fn<ScenarioWritingsHost['shelves']['save']>(() => Promise.resolve(saved)),
  }

  return { shelves, answer: (outcome: ScenarioDraftOutcome) => answers.shift()?.(outcome) }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('scenarioWritings', () => {
  it('черновик встаёт на полку сам, а плашка уходит', async () => {
    const { shelves, answer } = shelvesOf()
    const writings = scenarioWritings({ shelves, onChange: () => undefined, now: () => 5 })
    const [writing] = writings.start({ projectPath: '/p', description: 'check', scope: 'user' })

    expect(writing).toMatchObject({ description: 'check', scope: 'user', since: 5, failure: null })
    expect(shelves.draft).toHaveBeenCalledWith('/p', writing?.id, 'check', 'user')

    answer({ ok: true, scenario: DRAFTED })
    await settle()

    expect(shelves.save).toHaveBeenCalledWith('/p', DRAFTED, 'user')
    expect(writings.view()).toEqual([])
  })

  it('отказ модели и отказ полки - плашкой со своей причиной', async () => {
    const draft = shelvesOf()
    const drafts = scenarioWritings({ ...draft, onChange: () => undefined, now: () => 0 })

    drafts.start({ projectPath: '/p', description: 'x', scope: 'project' })
    draft.answer({ ok: false, error: 'timeout', cancelled: false })
    await settle()

    expect(drafts.view()[0]?.failure).toEqual({ kind: 'draft', error: 'timeout' })

    const shelf = shelvesOf({ ok: false, code: 'scenarioNotWritten' })
    const saves = scenarioWritings({ ...shelf, onChange: () => undefined, now: () => 0 })

    saves.start({ projectPath: '/p', description: 'x', scope: 'project' })
    shelf.answer({ ok: true, scenario: DRAFTED })
    await settle()

    expect(saves.view()[0]?.failure).toEqual({ kind: 'save', code: 'scenarioNotWritten' })
  })

  it('убранная плашка гасит черновик у полки, и поздний ответ на полку не ложится', async () => {
    const { shelves, answer } = shelvesOf()
    const writings = scenarioWritings({ shelves, onChange: () => undefined, now: () => 0 })
    const [writing] = writings.start({ projectPath: '/p', description: 'x', scope: 'user' })

    writings.drop(writing?.id ?? '')
    answer({ ok: true, scenario: DRAFTED })
    await settle()

    expect(shelves.cancelDraft).toHaveBeenCalledWith(writing?.id)
    expect(shelves.save).not.toHaveBeenCalled()
  })
})
