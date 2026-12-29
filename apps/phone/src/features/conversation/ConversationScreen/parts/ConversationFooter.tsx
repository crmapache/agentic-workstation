import { useTranslation } from 'react-i18next'

import type { ConversationWire } from '@agentic-workstation/remote-protocol/wire-types'

import type { useConversationScreen, useConversationCommands } from '../ConversationScreen.hooks'
import styles from '../ConversationScreen.module.scss'
import { PendingCard } from '../../PendingCard/PendingCard'
import type { OutgoingMessage } from '../../../../lib/attachments'
import { Composer } from '../../../../shell/Composer/Composer'
import type { ComposerSlash } from '../../../../shell/Composer/Composer.types'
import { CarryOnRow } from './CarryOnRow'
import { ConversationMeters } from './ConversationMeters'
import { QueuedMessages } from './QueuedMessages'
import { StopButton } from './StopButton'

/**
 * Низ разговора: решение хода (разрешение, вопрос, план), очередь сообщений в IDE, «продолжит
 * после лимита», контекст и лимиты аккаунта, поле и - пока ход идёт - Stop в ряду поля, как в IDE: под большим пальцем, а не
 * в углу шапки. Отправленное уходит сразу; в очередь IDE - только у провайдера, который посреди
 * хода сообщений не читает, и подсказка поля говорит об этом заранее.
 */
export const ConversationFooter = ({
  conversation,
  steering,
  draftKey,
  offset,
  screen,
  commands,
  slash,
  onSend,
}: {
  conversation: ConversationWire | undefined
  /** Провайдер читает сообщение посреди хода (ProviderCaps.steering). */
  steering: boolean
  draftKey: string
  /** Насколько часы IDE впереди часов телефона. */
  offset: number
  screen: ReturnType<typeof useConversationScreen>
  commands: ReturnType<typeof useConversationCommands>
  /** Подсказка «/»: каталог IDE и свои команды телефона. */
  slash: ComposerSlash
  /** Отправка поля: своя команда телефона или сообщение в разговор. */
  onSend: (message: OutgoingMessage) => Promise<boolean>
}) => {
  const { t } = useTranslation()
  const queues = conversation?.status === 'running' && !steering

  return (
    <div className={styles.footer}>
      {conversation?.pending && (
        <PendingCard
          key={conversation.pending.requestId}
          pending={conversation.pending}
          pendingCount={conversation.pendingCount}
          busy={screen.isDeciding || commands.isDismissing}
          onDecide={screen.handleDecide}
          onDismiss={commands.handleDismiss}
        />
      )}
      {conversation && (
        <QueuedMessages conversation={conversation} steering={steering} commands={commands} />
      )}
      {conversation?.carryOn && (
        <CarryOnRow
          carryOn={conversation.carryOn}
          offset={offset}
          busy={commands.isCancellingCarryOn}
          onCancel={commands.handleCancelCarryOn}
        />
      )}
      {conversation && <ConversationMeters conversation={conversation} offset={offset} />}
      <Composer
        draftKey={draftKey}
        placeholder={queues ? t('conversation.placeholderQueued') : t('conversation.placeholder')}
        sendLabel={t('conversation.send')}
        disabled={!conversation}
        actions={
          conversation?.status === 'running' && (
            <StopButton
              forceable={!!conversation.stopRequestedAt}
              stopping={screen.isStopping}
              forceStopping={commands.isForceStopping}
              onStop={screen.handleStop}
              onForceStop={commands.handleForceStop}
            />
          )
        }
        slash={slash}
        onSend={onSend}
      />
    </div>
  )
}
