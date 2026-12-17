import { Play, CheckCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../QueueCard.module.scss'
import type { QueueItemActionsProps } from '../QueueCard.types'
import { useScenarioActions } from '../../scenarios.actions'

/**
 * Кнопки вставшей строки - внизу справа её раскрытого раздела, там же, где пауза и остановки у
 * идущей (ADR 0231). Строка, с которой очередь пойдёт дальше (goOnOf), - яркое «Continue»: на
 * несделанном оно продолжает его прогон с места, на ждущем после остановки - пускает очередь с
 * него. Упавший или остановленный - ещё «Mark done»: работу доделали руками (в разговоре головы),
 * и очередь должна считать её сделанной.
 */
export const QueueItemActions = ({ queue, item, goOn }: QueueItemActionsProps) => {
  const { t } = useTranslation()
  const actions = useScenarioActions()
  const canMarkDone = item.state === 'failed' || item.state === 'stopped'
  // На несделанном Continue продолжает его прогон; на ждущем - очередь берёт его следующим.
  const goOnHint =
    item.state === 'waiting' ? t('scenarios.queues.items.goOnHint') : t('scenarios.run.carryOnHint')

  const handleGoOn = () => {
    if (goOn?.how === 'carryOn') void actions.carryOn(goOn.runId)
    else void actions.queue(queue.id, { kind: 'resume' })
  }

  const handleMarkDone = () => void actions.queue(queue.id, { kind: 'markDone', itemId: item.id })

  return (
    <div className={styles.controls} role="group" aria-label={t('scenarios.queues.controls.label')}>
      {goOn && (
        <Tooltip label={goOnHint}>
          <Button size="sm" variant="primary" icon={Play} onClick={handleGoOn}>
            {t('scenarios.queues.items.carryOn')}
          </Button>
        </Tooltip>
      )}
      {canMarkDone && (
        <Tooltip label={t('scenarios.queues.items.markDoneHint')}>
          <Button size="sm" icon={CheckCheck} onClick={handleMarkDone}>
            {t('scenarios.queues.items.markDone')}
          </Button>
        </Tooltip>
      )}
    </div>
  )
}
