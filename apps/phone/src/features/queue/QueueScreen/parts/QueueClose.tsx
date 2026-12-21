import { useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { QueueWire } from '@agentic-workstation/remote-protocol/wire-types'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import type { useQueueScreen } from '../QueueScreen.hooks'
import { ConfirmDialog } from '../../../../shell/ConfirmDialog/ConfirmDialog'

/**
 * Закрыть очередь (ADR 0259), как Close окна: ждущие не начнутся, прошлые прогоны остаются в
 * истории. Пустая worktree уходит вместе с очередью, с работой - остаётся на компьютере: удалить её
 * можно только там. Пока прогон идёт, IDE откажет (queueBusy) - сначала остановить его.
 */
export const QueueClose = ({
  queue,
  screen,
}: {
  queue: QueueWire
  screen: ReturnType<typeof useQueueScreen>
}) => {
  const { t } = useTranslation()
  const [isClosing, setIsClosing] = useState(false)
  const waiting = queue.items.filter((item) => item.state === 'waiting').length
  const text = [
    t('queue.closeText'),
    waiting > 0 && t('queue.closeWaiting', { count: waiting }),
    queue.workdir.kind === 'worktree' && t('queue.closeWorktree'),
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <>
      <IconButton
        icon={X}
        size="touch"
        label={t('queue.close')}
        disabled={screen.busy}
        onClick={() => setIsClosing(true)}
      />
      <ConfirmDialog
        open={isClosing}
        title={t('queue.closeConfirm', { name: queue.name })}
        text={text}
        confirmLabel={t('queue.close')}
        onConfirm={() => screen.queueAction({ kind: 'close' })}
        onClose={() => setIsClosing(false)}
      />
    </>
  )
}
