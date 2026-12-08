import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Dialog } from '@agentic-workstation/ui/Dialog'

import { keyLine } from '../panel-keys.utils'
import { usePanelStore } from '../panel.store'
import { useCloseTab } from '../tab-close.hooks'
import { tabName } from '../ConversationTabs/ConversationTabs.utils'
import styles from './CloseTabDialog.module.scss'
import type { CloseTabDialogProps } from './CloseTabDialog.types'

/**
 * «Закрыть?» перед закрытием вкладки (useRequestCloseTab): в поле набран текст, агент работает
 * или и то и другое. Называет вкладку и клавишу, которой её вернуть вместе с текстом. Про текст
 * в фокусе Cancel: человек мог нажать ⌘W посреди набора и следующим Enter хотел отправить, а не
 * закрыть. Про одного агента - Close: вопрос задаёт только ⌘W, и быстрый Enter его подтверждает.
 */
export const CloseTabDialog = ({ conversations }: CloseTabDialogProps) => {
  const { t } = useTranslation()
  const closing = usePanelStore((store) => store.closing)
  const setClosing = usePanelStore((store) => store.setClosing)
  const closeTab = useCloseTab()
  const conversation = conversations.find((one) => one.id === closing?.conversationId) ?? null
  const isGone = closing !== null && conversation === null

  // Вкладку закрыли в другом месте (телефон, агент) - вопрос снят совсем: ⇧⌘T вернёт её под
  // прежним id, и забытый вопрос всплыл бы снова.
  useEffect(() => {
    if (isGone) setClosing(null)
  }, [isGone, setClosing])

  const question = conversation ? closing?.question : undefined

  const handleCancel = () => setClosing(null)

  const handleSubmit = () => {
    setClosing(null)

    if (conversation) void closeTab(conversation)
  }

  return (
    <Dialog
      open={conversation !== null}
      title={question ? t(`agentPanel.tabs.closing.${question}.title`) : ''}
      onSubmit={handleSubmit}
      onClose={handleCancel}
      actions={
        <>
          <Button type="button" onClick={handleCancel}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            variant="primary"
            data-autofocus={question === 'working' || undefined}>
            {t('agentPanel.tabs.closing.close')}
          </Button>
        </>
      }>
      <div className={styles.body}>
        <div className={styles.subject}>{conversation && tabName(conversation, t)}</div>
        <p className={styles.note}>
          {question && t(`agentPanel.tabs.closing.${question}.note`, { key: keyLine('reopenTab') })}
        </p>
      </div>
    </Dialog>
  )
}
