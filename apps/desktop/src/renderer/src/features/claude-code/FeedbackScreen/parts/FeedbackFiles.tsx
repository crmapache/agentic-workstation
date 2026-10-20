import clsx from 'clsx'
import { X, Paperclip } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  FEEDBACK_MAX_FILES,
  FEEDBACK_MAX_FILE_BYTES,
  FEEDBACK_MAX_TOTAL_BYTES,
} from '@shared/claude-feedback'

import { Button } from '@amazing-ide/ui/Button'
import { Card } from '@amazing-ide/ui/Card'
import { IconButton } from '@amazing-ide/ui/IconButton'
import { Tooltip } from '@amazing-ide/ui/Tooltip'

import styles from '../FeedbackScreen.module.scss'
import type { FeedbackFilesProps } from '../FeedbackScreen.types'
import { pickNoteText } from '../FeedbackScreen.utils'
import { useFeedbackActions } from '../../feedback.queries'
import { shortName, humanBytes, totalBytes } from '../../feedback.utils'

/**
 * Вложения отзыва: список с размерами, «Add files» (системный диалог главного процесса),
 * счёт против потолков. Пути окно не знает - только имя и размер; убрать - по id.
 */
export const FeedbackFiles = ({ attachments, note }: FeedbackFilesProps) => {
  const { t } = useTranslation()
  const { attach, detach } = useFeedbackActions()
  const total = totalBytes(attachments)
  const isOver = attachments.length > FEEDBACK_MAX_FILES || total > FEEDBACK_MAX_TOTAL_BYTES

  return (
    <Card
      title={t('claudeCode.feedback.attachments')}
      description={t('claudeCode.feedback.attachmentsHint', {
        max: FEEDBACK_MAX_FILES,
        size: humanBytes(FEEDBACK_MAX_FILE_BYTES),
      })}
      actions={
        <Button
          size="sm"
          variant="secondary"
          icon={Paperclip}
          disabled={attachments.length >= FEEDBACK_MAX_FILES || attach.isPending}
          onClick={() => attach.mutate()}>
          {t('claudeCode.feedback.addFiles')}
        </Button>
      }>
      {attachments.length > 0 && (
        <ul className={styles.files}>
          {attachments.map((file) => (
            <li key={file.id} className={styles.file}>
              <Tooltip label={file.name} disabled={shortName(file.name) === file.name}>
                <span className={styles.fileName}>{shortName(file.name)}</span>
              </Tooltip>
              <span className={styles.fileSize}>{humanBytes(file.bytes)}</span>
              <IconButton
                icon={X}
                size="sm"
                label={t('claudeCode.feedback.removeFile', { name: file.name })}
                onClick={() => detach.mutate(file.id)}
              />
            </li>
          ))}
        </ul>
      )}
      {note && <p className={styles.note}>{pickNoteText(note, t)}</p>}
      <span className={clsx(styles.total, isOver && styles.over)}>
        {t('claudeCode.feedback.attachTotal', {
          count: attachments.length,
          max: FEEDBACK_MAX_FILES,
          size: humanBytes(total),
          budget: humanBytes(FEEDBACK_MAX_TOTAL_BYTES),
        })}
      </span>
    </Card>
  )
}
