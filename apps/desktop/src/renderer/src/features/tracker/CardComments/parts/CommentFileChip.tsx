import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { formatBytes } from '@agentic-workstation/feed-rules/file-size'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { FileIcon } from '@agentic-workstation/ui/FileIcon'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../CardComments.module.scss'
import type { CommentFileChipProps } from '../CardComments.types'

/**
 * Файл комментария плашкой: значок по имени, имя и размер; нажатие открывает его своей
 * программой (скачав из облака, если его здесь нет). Ещё едущий с другого компьютера - тихий и
 * не нажимается, как и удалённый навсегда ради места. Крестик - убрать из комментария (правка, новое поле).
 */
export const CommentFileChip = ({ file, onOpen, onRemove }: CommentFileChipProps) => {
  const { t } = useTranslation()
  const erased = file.state === 'erased'
  const pending = file.state === 'pending' || erased
  // Подписи плашки ровняются по имени файла: «trace.log» - по строчным, «README.md» - по заглавным.
  const textCase = letterCase(file.name)
  const body = (
    <>
      <FileIcon path={file.name} kind="file" size="sm" tone="inherit" />
      <span className={styles.fileName}>{file.name}</span>
      <span
        className={styles.fileSize}
        data-align-ignore="size follows the file name baseline: labels of one row share it (ADR 0184)">
        {erased ? t('tracker.comments.erased') : formatBytes(file.size)}
      </span>
    </>
  )

  return (
    <span className={styles.fileChip} data-pending={pending || undefined}>
      {onOpen && !pending ? (
        <Tooltip label={t('tracker.comments.openFile', { name: file.name })}>
          <button type="button" className={styles.fileOpen} data-case={textCase} onClick={onOpen}>
            {body}
          </button>
        </Tooltip>
      ) : (
        <Tooltip
          label={
            erased
              ? t('tracker.comments.erasedHint')
              : pending
                ? t('tracker.comments.pending')
                : file.name
          }>
          <span className={styles.fileOpen} data-case={textCase}>
            {body}
          </span>
        </Tooltip>
      )}
      {onRemove && (
        <IconButton
          icon={X}
          size="xs"
          label={t('tracker.comments.removeFile', { name: file.name })}
          onClick={onRemove}
        />
      )}
    </span>
  )
}
