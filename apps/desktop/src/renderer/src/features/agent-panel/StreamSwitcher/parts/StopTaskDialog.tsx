import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import { SHELL_KEYS } from '../StreamSwitcher.constants'
import type { StopTaskDialogProps } from '../StreamSwitcher.types'
import { useStopTask } from '../../agents.queries'

/**
 * «Stop this agent?» / «Stop this command?» перед крестиком на чипе: остановленную
 * работу не вернуть. Ход не трогается; о конце задачи CLI скажет сам, лентой.
 */
export const StopTaskDialog = ({ conversationId, target, onClose }: StopTaskDialogProps) => {
  const { t } = useTranslation()
  const stopTask = useStopTask()
  const title =
    target.kind === 'agent'
      ? 'agentPanel.agents.streams.stopAgentTitle'
      : SHELL_KEYS[target.kind].stopTitle

  const handleSubmit = () => {
    stopTask.mutate({ conversationId, taskId: target.taskId })
    onClose()
  }

  return (
    <ConfirmDialog
      open
      title={t(title)}
      subject={target.subject || undefined}
      cancelLabel={t('agentPanel.agents.streams.cancel')}
      confirmLabel={t('agentPanel.agents.streams.stop')}
      onConfirm={handleSubmit}
      onClose={onClose}
    />
  )
}
