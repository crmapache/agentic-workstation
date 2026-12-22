import { CircleDot, Paperclip } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { TextArea } from '@agentic-workstation/ui/TextArea'
import { ToggleChip } from '@agentic-workstation/ui/ToggleChip'

import { useComposer } from '../CardComments.hooks'
import styles from '../CardComments.module.scss'
import type { CommentComposerProps } from '../CardComments.types'
import { DuePicker } from '../../DuePicker/DuePicker'
import { CommentFileChip } from './CommentFileChip'

/**
 * Поле нового комментария над логом: текст, скрепка для файлов, вставка скриншота из буфера и
 * файлы, брошенные из Finder или дерева проекта. «Open item» делает его пунктом, который ещё надо
 * проверить, со своим сроком (ADR 0237): ждём ответа, обещание, проверка - на этой карточке, а не
 * отдельной. Comment и ⌘Enter отправляют.
 */
export const CommentComposer = ({ cardId, today }: CommentComposerProps) => {
  const { t } = useTranslation()
  const composer = useComposer(cardId)

  return (
    <div
      className={styles.composer}
      data-dropping={composer.dropping || undefined}
      onDragOver={composer.handleDragOver}
      onDragLeave={composer.handleDragLeave}
      onDrop={composer.handleDrop}>
      <TextArea
        label={t('tracker.comments.label')}
        hideLabel
        placeholder={t('tracker.comments.placeholder')}
        value={composer.text}
        onChange={composer.setText}
        onPaste={composer.handlePaste}
        onKeyDown={composer.handleKeyDown}
      />
      {composer.files.length > 0 && (
        <div className={styles.chips}>
          {composer.files.map((file) => (
            <CommentFileChip
              key={file.id}
              file={file}
              onRemove={() => composer.handleRemove(file.id)}
            />
          ))}
        </div>
      )}
      {composer.open && <DuePicker due={composer.due} today={today} onChange={composer.setDue} />}
      <div className={styles.composerBar}>
        <IconButton
          icon={Paperclip}
          size="sm"
          label={t('tracker.comments.attach')}
          busy={composer.adding}
          onClick={composer.handlePick}
        />
        <ToggleChip
          size="sm"
          label={t('tracker.comments.openItem')}
          leading={<CircleDot className={styles.chipIcon} aria-hidden />}
          pressed={composer.open}
          onChange={composer.setOpen}
        />
        <span className={styles.spacer} />
        <Button
          size="sm"
          variant="primary"
          disabled={!composer.canSend}
          onClick={composer.handleSend}>
          {t('tracker.comments.send')}
        </Button>
      </div>
    </div>
  )
}
