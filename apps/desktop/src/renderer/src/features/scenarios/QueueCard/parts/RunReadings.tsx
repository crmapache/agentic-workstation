import { runWorked } from '@agentic-workstation/feed-rules/run-clock'

import { useReadingsLine } from '../QueueCard.hooks'
import type { RunReadingsProps } from '../QueueCard.types'
import { CLOCK_TICK_MS } from '../../scenarios.constants'
import { ScenarioReadings } from '../../ScenarioReadings/ScenarioReadings'
import { useNow } from '../../../../lib/now.hooks'

/**
 * Показания прогона строки сразу за её состоянием (ADR 0231): сколько он на самом деле работал
 * (пауза и вопрос человеку часы не двигают - на них они и не тикают), токены и деньги, как только
 * появились. Идущий тикает, у законченного часы стоят на его конце.
 */
export const RunReadings = ({ run }: RunReadingsProps) => {
  const readingsLine = useReadingsLine()
  const now = useNow(run.state === 'running' || run.state === 'starting', CLOCK_TICK_MS)

  return (
    <ScenarioReadings
      layout="line"
      readings={readingsLine(runWorked(run, now), run.tokens, run.cost)}
    />
  )
}
