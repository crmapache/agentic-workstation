import { useTranslation } from 'react-i18next'

import { isRunAsking } from '@shared/scenario-runs'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'

import { BLANK_LINE } from '../QueueCard.constants'
import { useOpenRun } from '../QueueCard.hooks'
import styles from '../QueueCard.module.scss'
import type { QueueFocusProps } from '../QueueCard.types'
import { QueueFocusRoad } from './QueueFocusRoad'
import { QueueHold } from './QueueHold'
import { QueueItemActions } from './QueueItemActions'
import { RunControls } from './RunControls'

/**
 * Строка, на которой очередь стоит, раскрыта (ADR 0231) - на мягкой подложке под именем, в самой
 * строке, а не под всем списком: этап, дорога карточек (у вставшей - где кончилась), вопрос
 * прогона или почему очередь встала, и в самом низу справа - её кнопки. У идущей - пауза и
 * остановки, у вставшей - Continue и Mark done: что сделать и почему, стоят рядом. Вопрос -
 * оранжевым с «Answer»: единственное здесь, что ждёт человека.
 */
export const QueueFocus = ({ queue, item, run, goOn }: QueueFocusProps) => {
  const { t } = useTranslation()
  const openRun = useOpenRun(queue.id)
  const isRunning = item.state === 'running'
  const stage = run?.stageTitle || run?.at || ''

  const handleAnswer = () => {
    if (run) openRun(run.id)
  }

  return (
    <div className={styles.focus}>
      {/* У идущей строка этапа есть с первого кадра: появившись позже, она сдвигала бы дорогу. */}
      {(isRunning || stage) && <div className={styles.stage}>{stage || BLANK_LINE}</div>}
      {run && <QueueFocusRoad run={run} isRunning={isRunning} />}
      {isRunning && run && isRunAsking(run) && (
        <Notice
          tone="accent"
          label={t('scenarios.queues.running.asking')}
          actions={
            <Button size="sm" variant="tinted" onClick={handleAnswer}>
              {t('scenarios.queues.running.answer')}
            </Button>
          }>
          {run.asking || t('scenarios.queues.running.askingBlank')}
        </Notice>
      )}
      {!isRunning && goOn && queue.hold && <QueueHold queue={queue} hold={queue.hold} />}
      {isRunning ? (
        <RunControls queue={queue} item={item} live={run} />
      ) : (
        <QueueItemActions queue={queue} item={item} goOn={goOn} />
      )}
    </div>
  )
}
