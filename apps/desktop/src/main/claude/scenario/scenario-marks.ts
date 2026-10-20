import { answerLabel } from '@shared/claude-scenario-rules'
import type { RunSummary, ScenarioRun } from '@shared/claude-scenario-runs'

/** Сколько ответа брать в метку прогона. */
const MARK_CHARS = 40

const clockOf = (at: number): string => {
  const time = new Date(at)
  const pad = (value: number) => String(value).padStart(2, '0')

  return `${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}`
}

/**
 * Имя прогона для уведомления (markOf в ACC): сценарий и первый ответ, а когда рядом идёт ещё
 * прогон того же сценария - и время старта с секундами: два нажатия Run чаще всего в одну минуту.
 */
export const markOf = (run: ScenarioRun, live: readonly RunSummary[]): string => {
  const answer = answerLabel(run.inputs, MARK_CHARS)
  const crowded = live.filter((one) => one.scenarioId === run.scenarioId).length > 1
  const said = [answer, !answer || crowded ? clockOf(run.startedAt) : '']
    .filter(Boolean)
    .join(' · ')

  return said ? `${run.scenarioName} - ${said}` : run.scenarioName
}
