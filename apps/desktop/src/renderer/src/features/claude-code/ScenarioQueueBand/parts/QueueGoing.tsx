import { useTranslation } from 'react-i18next'

import styles from '../ScenarioQueueBand.module.scss'
import type { QueueGoingProps } from '../ScenarioQueueBand.types'
import { namedRun } from '../../scenarios-queue.utils'
import { runTone } from '../../scenarios-runs.utils'
import { StatusDot } from '../../StatusDot/StatusDot'

/**
 * Прогон, за которым стоит очередь, - строкой над записями: кто бы его ни поднял, следующая
 * запись ждёт его конца. Нажатие открывает его вкладку.
 */
export const QueueGoing = ({ standing, onOpenRun }: QueueGoingProps) => {
  const { t } = useTranslation()
  const { run, mark } = standing
  const tone = runTone(run)

  const handleOpen = () => onOpenRun(run.id)

  return (
    <div className={styles.going}>
      <StatusDot status={tone === 'failed' ? 'crashed' : tone} />
      <button type="button" className={styles.goingOpen} onClick={handleOpen}>
        <span className={styles.goingLabel}>{t('claudeCode.scenarios.queue.runningNow')}</span>
        <span className={styles.goingName}>{namedRun(run.scenarioName, mark)}</span>
      </button>
      <span className={styles.goingFact}>
        {t('claudeCode.scenarios.queue.cards', { done: run.done, total: run.total })}
      </span>
    </div>
  )
}
