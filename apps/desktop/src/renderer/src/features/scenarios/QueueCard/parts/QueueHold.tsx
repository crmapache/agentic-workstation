import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'

import styles from '../QueueCard.module.scss'
import type { QueueHoldProps } from '../QueueCard.types'
import { holdWords, holdItemOf, waitingItems } from '../../scenarios-queues.utils'
import { useScenarioActions } from '../../scenarios.actions'

/**
 * Очередь встала - почему. Пустить её может только человек, и кнопка для этого стоит на строке, с
 * которой очередь пойдёт дальше (Continue, goOnOf): на несделанном - продолжить его прогон с
 * карточки, где он встал (мимо него очередь не идёт, ADR 0082), на ждущем после остановки - взять
 * его следующим. Ждущих нет - идти очереди некуда, и полоса только убирается (Dismiss).
 */
export const QueueHold = ({ queue, hold }: QueueHoldProps) => {
  const { t } = useTranslation()
  const actions = useScenarioActions()
  const item = holdItemOf(queue)
  const name = item?.scenarioName ?? t('scenarios.queues.hold.someone')
  const isDanger = hold.reason === 'failed' || hold.reason === 'refused'
  // Закрытая очередь никого не возьмёт: Resume у неё только снимает остановку.
  const canDismiss = waitingItems(queue).length === 0 || queue.closedAt > 0
  const why = t(`scenarios.codes.${item?.refusal ?? 'unknown'}`, {
    defaultValue: t('scenarios.codes.unknown'),
  })

  const handleDismiss = () => void actions.queue(queue.id, { kind: 'resume' })

  return (
    <div role="status" className={clsx(styles.hold, isDanger && styles.holdDanger)}>
      <span className={styles.holdText}>
        {t(`scenarios.queues.hold.${holdWords(hold, item)}`, { name, why })}
      </span>
      {canDismiss && (
        <span className={styles.holdActions}>
          <Button size="sm" variant="secondary" onClick={handleDismiss}>
            {t('scenarios.queues.hold.dismiss')}
          </Button>
        </span>
      )}
    </div>
  )
}
