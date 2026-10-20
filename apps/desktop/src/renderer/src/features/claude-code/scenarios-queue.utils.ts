import { answerLabel } from '@shared/claude-scenario-rules'
import type { RunSummary } from '@shared/claude-scenario-runs'
import type { Scenario, ScenarioQueued, ScenarioQueueState } from '@shared/claude-scenarios'

import { MARK_CHARS } from './scenarios.constants'

/**
 * Очередь на экране (queue.ts в ACC): за кем стоит, на чём встала и что сделает «продолжить».
 * Имя сценария врёт ровно в обычной форме очереди - один круг работ против трёх задач, - поэтому
 * рядом с именем первый ответ прогона, когда рядом есть другой того же сценария.
 */

export type QueueStanding =
  | {
      kind: 'held'
      why: string
      name: string
      runId: string
      mark: string
      /** Идущий прогон, за которым встанет «продолжить»; нет - продолжить значит поднять следующий. */
      after: RunSummary | undefined
      afterMark: string
    }
  | { kind: 'going'; run: RunSummary; mark: string }
  | { kind: 'waiting' }
  | { kind: 'empty' }

/** Самый новый из идущих - за ним встанет очередь. Свой прогон очереди - первым. */
export const queueBehind = (
  queue: ScenarioQueueState | null,
  live: readonly RunSummary[],
): RunSummary | undefined =>
  (queue?.runId ? live.find((run) => run.id === queue.runId) : undefined) ??
  live.reduce<RunSummary | undefined>(
    (newest, run) => (!newest || run.startedAt > newest.startedAt ? run : newest),
    undefined,
  )

const runMark = (
  run: RunSummary | undefined,
  queue: ScenarioQueueState,
  live: readonly RunSummary[],
): string => {
  if (!run) return ''

  const twin =
    live.some((one) => one.id !== run.id && one.scenarioId === run.scenarioId) ||
    queue.waiting.some((entry) => entry.scenarioId === run.scenarioId)

  return twin ? answerLabel(run.inputs, MARK_CHARS) : ''
}

export const queueStanding = (
  queue: ScenarioQueueState | null,
  live: readonly RunSummary[],
  past: readonly RunSummary[],
): QueueStanding => {
  if (!queue) return { kind: 'empty' }

  if (queue.held) {
    const stoppedOn = queue.runId
      ? [...live, ...past].find((run) => run.id === queue.runId)
      : undefined
    const after = queueBehind({ ...queue, runId: '' }, live)

    return {
      kind: 'held',
      why: queue.heldWhy,
      name: queue.heldName,
      runId: queue.runId,
      mark: runMark(stoppedOn, queue, live),
      after,
      afterMark: runMark(after, queue, live),
    }
  }

  const going = queue.runId ? live.find((run) => run.id === queue.runId) : undefined

  if (going) return { kind: 'going', run: going, mark: runMark(going, queue, live) }

  return queue.waiting.length > 0 ? { kind: 'waiting' } : { kind: 'empty' }
}

/** «Имя (метка)» - или просто имя. */
export const namedRun = (name: string, mark: string): string => (mark ? `${name} (${mark})` : name)

/** Метки записей очереди: только у тех, чей сценарий стоит в очереди не один. */
export const queueMarks = (waiting: readonly ScenarioQueued[]): Record<string, string> =>
  Object.fromEntries(
    waiting.map((entry) => {
      const only = waiting.every(
        (other) => other.id === entry.id || other.scenarioId !== entry.scenarioId,
      )

      return [entry.id, only ? '' : answerLabel(entry.inputs, MARK_CHARS)]
    }),
  )

/** Записи очереди этого сценария - чтобы кнопка очереди на строке горела. */
export const queuedFor = (
  queue: ScenarioQueueState | null,
  scenario: Pick<Scenario, 'id' | 'scope'>,
): ScenarioQueued[] =>
  (queue?.waiting ?? []).filter(
    (entry) => entry.scenarioId === scenario.id && entry.scope === scenario.scope,
  )
