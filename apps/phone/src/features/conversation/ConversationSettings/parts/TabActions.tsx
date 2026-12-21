import { useState } from 'react'
import { Pin, Split, PinOff, XSquare } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { ConversationWire } from '@agentic-workstation/remote-protocol/wire-types'
import { Button } from '@agentic-workstation/ui/Button'
import { Section } from '@agentic-workstation/ui/Section'

import styles from '../ConversationSettings.module.scss'
import type { useTabActions } from '../../conversation-tabs.hooks'
import { ConfirmDialog } from '../../../../shell/ConfirmDialog/ConfirmDialog'

/**
 * Вкладка в окне IDE (ADR 0259): закрепить, форкнуть весь разговор и закрыть вкладку - разговор
 * остаётся в истории. Идущий разговор закрывается через «точно?»: его работа остановится.
 */
export const TabActions = ({
  conversation,
  tab,
  onDone,
}: {
  conversation: ConversationWire
  tab: ReturnType<typeof useTabActions>
  /** Действие ушло: лист настроек закрывается - форк и закрытие уводят с экрана. */
  onDone: () => void
}) => {
  const { t } = useTranslation()
  const [isConfirming, setIsConfirming] = useState(false)
  const pinned = conversation.pinned === true

  const handleClose = () => {
    onDone()
    tab.handleClose()
  }

  return (
    <Section size="sm" title={t('conversation.tab.title')}>
      <div className={styles.tabActions}>
        <Button
          size="touch"
          icon={pinned ? PinOff : Pin}
          disabled={tab.busy}
          onClick={() => tab.handlePin(!pinned)}>
          {t(pinned ? 'conversation.tab.unpin' : 'conversation.tab.pin')}
        </Button>
        {tab.canFork && (
          <Button
            size="touch"
            icon={Split}
            disabled={tab.busy}
            onClick={() => {
              onDone()
              tab.handleFork(null)
            }}>
            {t('conversation.tab.fork')}
          </Button>
        )}
        <Button
          size="touch"
          icon={XSquare}
          disabled={tab.busy}
          onClick={() => (conversation.status === 'idle' ? handleClose() : setIsConfirming(true))}>
          {t('conversation.tab.close')}
        </Button>
      </div>
      <ConfirmDialog
        open={isConfirming}
        title={t('conversation.tab.closeTitle')}
        text={t('conversation.tab.closeText')}
        confirmLabel={t('conversation.tab.close')}
        onConfirm={handleClose}
        onClose={() => setIsConfirming(false)}
      />
    </Section>
  )
}
