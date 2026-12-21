import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { QueueWire } from '@agentic-workstation/remote-protocol/wire-types'
import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'

import type { useQueueScreen } from '../QueueScreen.hooks'
import styles from '../QueueScreen.module.scss'
import { holdCarriesOn, heldUnfinished } from '../QueueScreen.utils'
import { ConfirmDialog } from '../../../../shell/ConfirmDialog/ConfirmDialog'

/**
 * Очередь стоит: продолжить её - или, если она встала на несделанном, отметить его сделанным
 * руками (ADR 0259), как «Mark done» окна: работу доделали сами, и очередь считает её сделанной.
 * Отметка - через «точно?»: прогон после неё уже не продолжить. IDE постарше отметки не знает -
 * кнопки нет (desk).
 */
export const QueueHold = ({
  queue,
  screen,
  canMarkDone,
}: {
  queue: NonNullable<QueueWire>
  screen: ReturnType<typeof useQueueScreen>
  canMarkDone: boolean
}) => {
  const { t } = useTranslation()
  const [isMarking, setIsMarking] = useState(false)
  const unfinished = canMarkDone ? heldUnfinished(queue) : null

  return (
    <Card
      title={t('queue.heldTitle')}
      description={t(`queue.holdReason.${queue.hold?.reason ?? ''}`, { defaultValue: '' })}>
      <div className={styles.holdActions}>
        <Button
          size="touch"
          variant="primary"
          disabled={screen.busy}
          onClick={() => screen.queueAction({ kind: 'resume' })}>
          {t(holdCarriesOn(queue) ? 'queue.carryOn' : 'queue.resume')}
        </Button>
        {unfinished && (
          <Button size="touch" disabled={screen.busy} onClick={() => setIsMarking(true)}>
            {t('queue.markDone')}
          </Button>
        )}
      </div>
      {unfinished && (
        <ConfirmDialog
          open={isMarking}
          title={t('queue.markDoneConfirm', { name: unfinished.scenarioName })}
          text={t('queue.markDoneText')}
          confirmLabel={t('queue.markDone')}
          tone="primary"
          onConfirm={() => screen.queueAction({ kind: 'markDone', itemId: unfinished.id })}
          onClose={() => setIsMarking(false)}
        />
      )}
    </Card>
  )
}
