import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import type { AlongsideDialogProps } from '../QueueCard.types'
import { useScenarioActions } from '../../scenarios.actions'
import { queueNames } from '../../../../state/queue-folder.utils'

/**
 * «Run alongside now?» - то же предупреждение про общую папку, что в окне запуска: очередь начнёт
 * сразу рядом с держателями, и обе будут править одни файлы. Ждущие в очереди к папке остаются на
 * своих местах.
 */
export const AlongsideDialog = ({ queue, wait, onClose }: AlongsideDialogProps) => {
  const { t } = useTranslation()
  const actions = useScenarioActions()
  const beside = wait.holders.length > 0 ? wait.holders.map((one) => one.queue) : wait.ahead

  const handleSubmit = () => {
    onClose()
    void actions.queue(queue.id, { kind: 'alongside' })
  }

  return (
    <ConfirmDialog
      open
      title={t('scenarios.queues.turn.dialog.title', { name: queue.name })}
      note={t('scenarios.queues.turn.dialog.text', { names: queueNames(beside) })}
      cancelLabel={t('common.cancel')}
      confirmLabel={t('scenarios.queues.turn.dialog.confirm')}
      tone="primary"
      onConfirm={handleSubmit}
      onClose={onClose}
    />
  )
}
