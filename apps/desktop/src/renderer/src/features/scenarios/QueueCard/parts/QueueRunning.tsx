import { useTranslation } from 'react-i18next'

import { isRunAsking } from '@shared/scenario-runs'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'
import { ProgressBar } from '@agentic-workstation/ui/ProgressBar'

import { BLANK_LINE } from '../QueueCard.constants'
import { useOpenRun } from '../QueueCard.hooks'
import styles from '../QueueCard.module.scss'
import type { QueueRunningProps } from '../QueueCard.types'
import { roadMood } from '../../scenarios-queues.utils'
import { ScenarioRoadmap } from '../../ScenarioRoadmap/ScenarioRoadmap'
import { RunControls } from './RunControls'

/**
 * Идущий сценарий подробно - внутри его же строки очереди, а не под всем списком: в длинной
 * очереди блок внизу уезжал из виду. Своим разделом за чертой под шапкой и цифрами: этап, дорога
 * карточек (как в окне прогона), вопрос, если прогон встал на нём, и в самом низу у правого края -
 * пауза и остановки. Вопрос - оранжевым с «Answer»: единственное здесь, что ждёт человека. Дороги
 * ещё нет - полоса доли готовых карточек.
 */
export const QueueRunning = ({ queue, item, live }: QueueRunningProps) => {
  const { t } = useTranslation()
  const openRun = useOpenRun(queue.id)

  const handleAnswer = () => {
    if (live) openRun(live.id)
  }

  return (
    <div className={styles.running}>
      <div className={styles.runningBody}>
        {/* Строка этапа есть с первого кадра: появившись позже, она сдвигала бы дорогу. Имя
            сценария сюда не идёт - оно и так стоит в шапке строки. */}
        <div className={styles.stage}>{live?.stageTitle || live?.at || BLANK_LINE}</div>
        {/* Дорога - в своём ряду: её ширина задана как доля ряда, и в столбике она стала бы высотой. */}
        {live && (
          <div className={styles.road}>
            {live.roadmap.length > 0 ? (
              // Дорога своей ширины: растянутая, она разводила бы кружки по всей строке.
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
          </div>
        )}
        {live && isRunAsking(live) && (
          <Notice
            tone="accent"
            label={t('scenarios.queues.running.asking')}
            actions={
              <Button size="sm" variant="tinted" onClick={handleAnswer}>
                {t('scenarios.queues.running.answer')}
              </Button>
            }>
            {live.asking || t('scenarios.queues.running.askingBlank')}
          </Notice>
        )}
        <RunControls queue={queue} item={item} live={live} />
      </div>
    </div>
  )
}
