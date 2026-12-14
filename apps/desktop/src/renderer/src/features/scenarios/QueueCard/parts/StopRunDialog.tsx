import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import type { StopRunDialogProps } from '../QueueCard.types'
import { useScenarioActions } from '../../scenarios.actions'

/**
 * «Stop X?» перед тем, как оборвать идущий сценарий. Оборванный считается несделанным, и очередь
 * встаёт на нём сама (ADR 0082): после него ничего не стартует, пока его не продолжат с места или
 * не пометят выполненным, - спрашивать «держать ли очередь» незачем.
 */
export const StopRunDialog = ({ queue, item, runId, onClose }: StopRunDialogProps) => {
  const { t } = useTranslation()
  const actions = useScenarioActions()

  const handleSubmit = () => {
    onClose()
    void actions.control({ queueId: queue.id }, runId, 'stop')
  }

  return (
    <ConfirmDialog
      open
      title={t('scenarios.queues.stopDialog.title', { name: item.scenarioName })}
      note={t('scenarios.queues.stopDialog.text')}
      cancelLabel={t('common.cancel')}
      confirmLabel={t('scenarios.queues.stopDialog.confirm')}
      onConfirm={handleSubmit}
      onClose={onClose}
    />
  )
}
