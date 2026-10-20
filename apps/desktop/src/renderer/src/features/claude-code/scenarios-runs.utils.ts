import { answerLabel } from '@shared/claude-scenario-rules'
import type { RunState, RunSummary, ScenarioRun } from '@shared/claude-scenario-runs'
import type { Scenario } from '@shared/claude-scenarios'

import { MARK_CHARS } from './scenarios.constants'

/** Идущие - свежие первыми. */
export const runningRuns = (live: readonly RunSummary[]): RunSummary[] =>
  [...live].sort((left, right) => right.startedAt - left.startedAt)

/** Прошлые - всё с диска, кроме идущих: живой список - единственная правда о том, что идёт. */
export const pastRuns = (runs: readonly RunSummary[], live: readonly RunSummary[]): RunSummary[] =>
  runs.filter((run) => !live.some((one) => one.id === run.id))

/** Прогоны сценария: по id, а полка решает только между двойниками (переложенный сценарий не теряет их). */
export const runsOf = <Run extends Pick<RunSummary, 'scenarioId' | 'scope'>>(
  runs: readonly Run[],
  scenario: Pick<Scenario, 'id' | 'scope'>,
  scenarios: readonly Pick<Scenario, 'id' | 'scope'>[],
): Run[] => {
  const twin = scenarios.some((one) => one.id === scenario.id && one.scope !== scenario.scope)

  return runs.filter(
    (run) => run.scenarioId === scenario.id && (!twin || run.scope === scenario.scope),
  )
}

/** Тон точки прогона: работает, ждёт человека, готово, упало, стоит. */
export type RunTone = 'running' | 'attention' | 'done' | 'failed' | 'idle'

/**
 * Тон состояния прогона - одна таблица для вкладки, карточки и строки. Пауза и стоп - серые:
 * оба поставлены рукой человека. Пауза поверх вопроса - акцентная: на него можно ответить.
 */
export const runTone = (
  run: { state: RunState; asking?: string | undefined },
  live = true,
): RunTone => {
  if (run.state === 'failed') return 'failed'
  if (run.state === 'done') return 'done'
  if (run.state === 'stopped' || !live) return 'idle'
  if (run.state === 'blocked') return 'attention'
  if (run.state === 'paused') return run.asking ? 'attention' : 'idle'

  return 'running'
}

/** Тон хаба - самое срочное из идущих; зелёным и красным он не бывает. */
export const hubTone = (live: readonly RunSummary[]): RunTone => {
  const tones = live.map((run) => runTone(run))

  if (tones.includes('attention')) return 'attention'

  return tones.includes('running') ? 'running' : 'idle'
}

const clockOf = (at: number): string => {
  const time = new Date(at)
  const pad = (value: number) => String(value).padStart(2, '0')

  return `${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}`
}

/**
 * Метки прогонов одного сценария: первый ответ, а при совпадении ответов - ещё и время старта
 * с секундами. Прогон, у сценария которого он один, метки не несёт.
 */
export const runMarks = (
  runs: readonly Pick<RunSummary, 'id' | 'scenarioId' | 'inputs' | 'startedAt'>[],
): Record<string, string> => {
  const said = new Map(runs.map((run) => [run.id, answerLabel(run.inputs, MARK_CHARS)]))

  return Object.fromEntries(
    runs.map((run) => {
      const only = runs.every((other) => other.id === run.id || other.scenarioId !== run.scenarioId)

      if (only) return [run.id, '']

      const answer = said.get(run.id) ?? ''
      const alone = runs.every((other) => other.id === run.id || said.get(other.id) !== answer)

      return [
        run.id,
        answer && alone ? answer : [answer, clockOf(run.startedAt)].filter(Boolean).join(' · '),
      ]
    }),
  )
}

/** Подхватить можно остановленный или упавший прогон, чья голова поднималась. */
export const isResumable = (run: Pick<ScenarioRun, 'state' | 'headConversationId'>): boolean =>
  (run.state === 'stopped' || run.state === 'failed') && run.headConversationId.length > 0
