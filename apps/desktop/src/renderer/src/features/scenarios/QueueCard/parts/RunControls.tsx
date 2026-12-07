import { useState } from 'react'
import { Play, Pause, Square, OctagonPause } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'

import styles from '../QueueCard.module.scss'
import type { RunControlsProps } from '../QueueCard.types'
import { useScenarioActions } from '../../scenarios.actions'
import { StopRunDialog } from './StopRunDialog'

/**
 * Кнопки идущего сценария - у правого края его строки, рядом с цифрами прогона: пауза сразу
 * (процессы живы, продолжит с места), «Stop after current» - дать ему кончить и дальше не брать,
 * Stop - оборвать (с вопросом). Пока сводки прогона нет, пауза и Stop неактивны: держать и
 * обрывать ещё нечего.
 */
export const RunControls = ({ queue, item, live }: RunControlsProps) => {
  const { t } = useTranslation()
  const actions = useScenarioActions()
  const [isStopping, setIsStopping] = useState(false)
  const isPaused = live?.state === 'paused'
  const isMarked = queue.stopAfterItemId === item.id

  const handlePause = () => {
    if (live) void actions.control({ queueId: queue.id }, live.id, isPaused ? 'resume' : 'pause')
  }

  const handleStopAfter = () =>
    void actions.queue(queue.id, { kind: 'stopAfter', itemId: isMarked ? null : item.id })

  const handleStop = () => setIsStopping(true)

  const handleStopClosed = () => setIsStopping(false)

  return (
    <div className={styles.controls} role="group" aria-label={t('scenarios.queues.controls.label')}>
      <Button
        size="sm"
        variant={isPaused ? 'primary' : 'secondary'}
        icon={isPaused ? Play : Pause}
        disabled={!live}
        onClick={handlePause}>
        {isPaused ? t('scenarios.queues.controls.resume') : t('scenarios.queues.controls.pause')}
      </Button>
      <Button size="sm" icon={OctagonPause} onClick={handleStopAfter}>
        {isMarked
          ? t('scenarios.queues.controls.keepGoing')
          : t('scenarios.queues.controls.stopAfterCurrent')}
      </Button>
      <Button size="sm" icon={Square} disabled={!live} onClick={handleStop}>
        {t('scenarios.queues.controls.stop')}
      </Button>
      {isStopping && live && (
        <StopRunDialog queue={queue} item={item} runId={live.id} onClose={handleStopClosed} />
      )}
    </div>
  )
}
