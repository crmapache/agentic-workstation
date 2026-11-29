import { useTranslation } from 'react-i18next'

import { isRunAsking } from '@shared/scenario-runs'

import { Button } from '@agentic-workstation/ui/Button'
import { ProgressBar } from '@agentic-workstation/ui/ProgressBar'

import { BLANK_LINE } from '../QueueCard.constants'
import { useOpenRun } from '../QueueCard.hooks'
import styles from '../QueueCard.module.scss'
import type { QueueRunningProps } from '../QueueCard.types'
import { roadMood } from '../../scenarios-queues.utils'
import { ScenarioRoadmap } from '../../ScenarioRoadmap/ScenarioRoadmap'
import { RunControls } from './RunControls'
import { RunReadings } from './RunReadings'

/**
 * Идущий сценарий подробно - внутри его же строки очереди, а не под всем списком: в длинной
 * очереди блок внизу уезжал из виду. Этап, дорога карточек и цифры одной строкой (как в окне
 * прогона), вопрос, если прогон встал на нём, и кнопки. Вопрос - оранжевым с «Answer»:
 * единственное здесь, что ждёт человека. Дороги ещё нет - полоса доли готовых карточек.
 */
export const QueueRunning = ({ queue, item, live }: QueueRunningProps) => {
  const { t } = useTranslation()
  const openRun = useOpenRun(queue.id)

  const handleAnswer = () => {
    if (live) openRun(live.id)
  }

  return (
    <div className={styles.running}>
      {live && (
        <>
          {/* Строка этапа есть с первого кадра: появившись позже, она сдвигала бы дорогу. Имя
              сценария сюда не идёт - оно и так стоит строкой выше. */}
          <div className={styles.stage}>{live.stageTitle || live.at || BLANK_LINE}</div>
          <div className={styles.runFacts}>
            {live.roadmap.length > 0 ? (
              // Дорога своей ширины: иначе цифры уехали бы в дальний конец строки.
              <ScenarioRoadmap stops={live.roadmap} mood={roadMood(live.state)} ownWidth />
            ) : (
              <div className={styles.progress}>
                <ProgressBar
                  value={live.total > 0 ? live.done / live.total : 0}
                  label={t('scenarios.queues.running.progress')}
                />
                <span className={styles.progressCount}>
                  {t('scenarios.queues.running.cards', { done: live.done, total: live.total })}
                </span>
              </div>
            )}
            <RunReadings live={live} />
          </div>
          {isRunAsking(live) && (
            <div className={styles.ask}>
              <span className={styles.askLabel}>{t('scenarios.queues.running.asking')}</span>
              <span className={styles.askText}>
                {live.asking || t('scenarios.queues.running.askingBlank')}
              </span>
              <Button size="sm" variant="primary" onClick={handleAnswer}>
                {t('scenarios.queues.running.answer')}
              </Button>
            </div>
          )}
        </>
      )}
      <RunControls queue={queue} item={item} live={live} />
    </div>
  )
}
