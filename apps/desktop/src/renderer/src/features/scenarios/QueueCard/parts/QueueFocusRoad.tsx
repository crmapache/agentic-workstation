import { useTranslation } from 'react-i18next'

import { ProgressBar } from '@agentic-workstation/ui/ProgressBar'

import styles from '../QueueCard.module.scss'
import type { QueueFocusRoadProps } from '../QueueCard.types'
import { roadMood } from '../../scenarios-queues.utils'
import { ScenarioRoadmap } from '../../ScenarioRoadmap/ScenarioRoadmap'

/**
 * Где прогон строки: дорога карточек, как в окне прогона (у вставшего - смотрит туда, где он
 * кончился), а пока дороги нет - полоса доли готовых карточек и «3/12 cards».
 */
export const QueueFocusRoad = ({ run, isRunning }: QueueFocusRoadProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.road}>
      {run.roadmap.length > 0 ? (
        // Дорога своей ширины: растянутая, она разводила бы кружки по всей строке.
        <ScenarioRoadmap
          stops={run.roadmap}
          mood={isRunning ? roadMood(run.state) : 'over'}
          ownWidth
        />
      ) : (
        <>
          <span className={styles.roadBar}>
            <ProgressBar
              value={run.total > 0 ? run.done / run.total : 0}
              label={t('scenarios.queues.running.progress')}
            />
          </span>
          <span className={styles.roadCount}>
            {t('scenarios.queues.running.cards', { done: run.done, total: run.total })}
          </span>
        </>
      )}
    </div>
  )
}
