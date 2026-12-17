import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { ProgressBar } from '@agentic-workstation/ui/ProgressBar'

import { useReadingsLine } from '../QueueCard.hooks'
import styles from '../QueueCard.module.scss'
import type { QueueProgressProps } from '../QueueCard.types'
import { stepToneOf, queueTotals } from '../QueueCard.utils'
import { runningItemOf } from '../../scenarios-queues.utils'
import { CLOCK_TICK_MS } from '../../scenarios.constants'
import { ScenarioReadings } from '../../ScenarioReadings/ScenarioReadings'
import { useNow } from '../../../../lib/now.hooks'

/**
 * Ход всей очереди под её именем (ADR 0231): полоса по сценариям - кусок на строку тоном её
 * состояния, по порядку строк (видно, сколько готово и где встало), «12/15 done» и итог прогонов.
 * Пока сценарий идёт, итог тикает вместе с его часами. Пометки в ход не входят.
 */
export const QueueProgress = ({ queue, live, runs }: QueueProgressProps) => {
  const { t } = useTranslation()
  const readingsLine = useReadingsLine()
  const now = useNow(runningItemOf(queue) !== null, CLOCK_TICK_MS)
  const totals = queueTotals(queue, live, runs, now)
  const count = t('scenarios.queues.progress.count', { done: totals.done, total: totals.total })
  const steps = queue.items
    .filter((item) => !item.placeholder)
    .map((item) => ({ key: item.id, tone: stepToneOf(item, live) }))

  return (
    <div className={clsx(styles.progress, styles.underName)}>
      <span className={styles.progressBar}>
        <ProgressBar steps={steps} label={count} />
      </span>
      <span className={styles.progressCount}>{count}</span>
      {totals.worked > 0 && (
        <ScenarioReadings
          layout="line"
          strong
          readings={readingsLine(totals.worked, totals.tokens, totals.cost)}
        />
      )}
    </div>
  )
}
