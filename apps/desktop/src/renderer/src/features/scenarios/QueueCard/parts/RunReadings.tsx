import { Coins, Timer, CircleDollarSign } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useClock } from '../QueueCard.hooks'
import type { RunReadingsProps } from '../QueueCard.types'
import { formatCost, formatTokens } from '../../scenarios-format.utils'
import { runWorked } from '../../scenarios-timeline.utils'
import { CLOCK_TICK_MS } from '../../scenarios.constants'
import { ScenarioReadings } from '../../ScenarioReadings/ScenarioReadings'
import { waitClock } from '../../../../lib/dates.utils'

/**
 * Показания прогона строки столбиком у правого края: сколько он на самом деле работал (пауза и
 * вопрос человеку часы не двигают - на них они и не тикают), токены и деньги, как только
 * появились. Идущий тикает, у законченного часы стоят на его конце.
 */
export const RunReadings = ({ run }: RunReadingsProps) => {
  const { t } = useTranslation()
  const now = useClock(run.state === 'running' || run.state === 'starting', CLOCK_TICK_MS)

  const worked = {
    key: 'worked',
    label: t('scenarios.queues.readings.worked'),
    value: waitClock(runWorked(run, now)),
    icon: Timer,
  }
  const tokens = {
    key: 'tokens',
    label: t('scenarios.queues.readings.tokens'),
    value: formatTokens(run.tokens),
    icon: Coins,
  }
  const cost = {
    key: 'cost',
    label: t('scenarios.queues.readings.cost'),
    value: formatCost(run.cost),
    icon: CircleDollarSign,
  }

  return (
    <ScenarioReadings
      layout="column"
      readings={[worked, ...(run.tokens > 0 ? [tokens] : []), ...(run.cost > 0 ? [cost] : [])]}
    />
  )
}
