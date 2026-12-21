import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { CommandArgs } from '@agentic-workstation/remote-protocol/commands'
import type {
  ProviderCaps,
  ConversationWire,
} from '@agentic-workstation/remote-protocol/wire-types'
import { Button } from '@agentic-workstation/ui/Button'
import { Modal } from '@agentic-workstation/ui/Modal'
import { Section } from '@agentic-workstation/ui/Section'
import { TextField } from '@agentic-workstation/ui/TextField'

import type { useTabActions } from '../conversation-tabs.hooks'
import { modelOptions, effortOptions } from '../../../lib/options.utils'
import { useCommand } from '../../../state/commands.hooks'
import { ConfirmDialog } from '../../../shell/ConfirmDialog/ConfirmDialog'
import { OptionList } from '../../../shell/OptionList/OptionList'
import styles from './ConversationSettings.module.scss'
import { fastOffered, modesOffered } from './ConversationSettings.utils'
import { FastMode } from './parts/FastMode'
import { ModeChoice } from './parts/ModeChoice'
import { TabActions } from './parts/TabActions'

type Effort = CommandArgs<'conversation.setEffort'>['effort']

/**
 * Настройки живого разговора: имя, модель, усилие и режим разрешений - в порядке индикатора под
 * полем окна IDE, - и быстрый режим (у модели, которая его умеет). Режим - любой, что окно даёт
 * этой вкладке (ADR 0076): разговор можно оставить работать самого. Вкладка окна - закрепить,
 * форкнуть, закрыть (ADR 0259). Внизу, отдельно, - удалить разговор насовсем, через «точно?» с
 * последствием словами (ADR 0155).
 */
export const ConversationSettings = ({
  open,
  agentId,
  conversation,
  provider,
  canDelete,
  onDelete,
  tab,
  onClose,
}: {
  open: boolean
  agentId: string
  conversation: ConversationWire
  provider: ProviderCaps
  /** IDE умеет удалять разговор (CAP_DELETE): иначе кнопки нет. */
  canDelete: boolean
  onDelete: () => void
  /** Вкладка окна (ADR 0259); у IDE постарше - без кнопок. */
  tab: ReturnType<typeof useTabActions>
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const [title, setTitle] = useState(conversation.title)
  const [isConfirming, setIsConfirming] = useState(false)
  const rename = useCommand(agentId, 'conversation.rename')
  const setModel = useCommand(agentId, 'conversation.setModel')
  const setEffort = useCommand(agentId, 'conversation.setEffort')
  const conversationId = conversation.id

  const handleRename = () => {
    if (title.trim()) rename.mutate({ conversationId, title: title.trim() })
  }

  const handleDelete = () => {
    onClose()
    onDelete()
  }

  return (
    <>
      <Modal
        open={open}
        title={t('conversation.settings.title')}
        description={conversation.title}
        closeLabel={t('common.close')}
        closeSize="touch"
        footer={
          canDelete && (
            <div className={styles.delete}>
              <Button size="touch" variant="danger" onClick={() => setIsConfirming(true)}>
                {t('conversation.delete.button')}
              </Button>
            </div>
          )
        }
        onClose={onClose}>
        <div className={styles.settings}>
          <div className={styles.rename}>
            <TextField
              size="touch"
              label={t('conversation.settings.name')}
              value={title}
              maxLength={100}
              onChange={setTitle}
            />
            <Button
              size="touch"
              disabled={!title.trim() || title.trim() === conversation.title || rename.isPending}
              onClick={handleRename}>
              {t('conversation.settings.rename')}
            </Button>
          </div>
          <Section size="sm" title={t('conversation.settings.model')}>
            <OptionList
              label={t('conversation.settings.model')}
              options={modelOptions(t, provider)}
              isSelected={(value) => (conversation.model ?? '') === value}
              onSelect={(value) => setModel.mutate({ conversationId, model: value || null })}
            />
          </Section>
          <Section size="sm" title={t('conversation.settings.effort')}>
            <OptionList
              label={t('conversation.settings.effort')}
              options={effortOptions(t, provider, conversation.model ?? conversation.activeModel)}
              isSelected={(value) => (conversation.effort ?? '') === value}
              onSelect={(value) =>
                setEffort.mutate({ conversationId, effort: (value || null) as Effort })
              }
            />
          </Section>
          {modesOffered(conversation) && (
            <ModeChoice agentId={agentId} conversation={conversation} provider={provider} />
          )}
          {fastOffered(conversation, provider) && (
            <FastMode agentId={agentId} conversation={conversation} />
          )}
          {tab.available && <TabActions conversation={conversation} tab={tab} onDone={onClose} />}
        </div>
      </Modal>
      <ConfirmDialog
        open={isConfirming}
        title={t('conversation.delete.title')}
        text={t('conversation.delete.text')}
        confirmLabel={t('conversation.delete.button')}
        onConfirm={handleDelete}
        onClose={() => setIsConfirming(false)}
      />
    </>
  )
}
