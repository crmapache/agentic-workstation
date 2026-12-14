import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import { useDeleteChat } from '../chat-delete.hooks'
import { usePanelStore } from '../panel.store'
import type { DeleteChatDialogProps } from './DeleteChatDialog.types'

/**
 * «Delete this chat?» перед удалением разговора насовсем (ADR 0155) - вкладки, прошлого из
 * истории или закрытой: вернуть его нечем, поэтому вопрос называет разговор и что с ним станет.
 * Кнопка удаления красная и не в фокусе: Enter сразу после меню разговор не сотрёт.
 */
export const DeleteChatDialog = ({ project, target }: DeleteChatDialogProps) => {
  const { t } = useTranslation()
  const setDeleting = usePanelStore((store) => store.setDeleting)
  const deleteChat = useDeleteChat()

  const handleCancel = () => setDeleting(null)

  const handleSubmit = () => {
    setDeleting(null)

    if (target) void deleteChat(project, target)
  }

  return (
    <ConfirmDialog
      open={target !== null}
      title={t('agentPanel.deleteChat.title')}
      subject={target?.title}
      note={t('agentPanel.deleteChat.note')}
      cancelLabel={t('common.cancel')}
      confirmLabel={t('agentPanel.deleteChat.submit')}
      onConfirm={handleSubmit}
      onClose={handleCancel}
    />
  )
}
