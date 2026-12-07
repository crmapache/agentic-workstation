import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Dialog } from '@agentic-workstation/ui/Dialog'

import { useDeleteChat } from '../chat-delete.hooks'
import { usePanelStore } from '../panel.store'
import styles from './DeleteChatDialog.module.scss'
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
    <Dialog
      open={target !== null}
      title={t('agentPanel.deleteChat.title')}
      onSubmit={handleSubmit}
      onClose={handleCancel}
      actions={
        <>
          <Button type="button" onClick={handleCancel}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="danger">
            {t('agentPanel.deleteChat.submit')}
          </Button>
        </>
      }>
      <div className={styles.body}>
        <div className={styles.subject}>{target?.title}</div>
        <p className={styles.note}>{t('agentPanel.deleteChat.note')}</p>
      </div>
    </Dialog>
  )
}
