import { useTranslation } from 'react-i18next'

import { formatBytes } from '@agentic-workstation/feed-rules/file-size'
import type { TrackerFileWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { FileIcon } from '@agentic-workstation/ui/FileIcon'

import styles from '../CardScreen.module.scss'

/**
 * Файлы комментария (ADR 0236): картинка с миниатюрой - превью, нажатие - крупно; остальные файлы
 * и картинки без миниатюры (байтов нет на Mac или не влезли в ответ) - плашкой с именем и
 * размером. Сами файлы открываются в IDE: телефону они не едут.
 */
export const CommentFiles = ({
  files,
  onOpen,
}: {
  files: readonly TrackerFileWire[]
  onOpen: (file: TrackerFileWire) => void
}) => {
  const { t } = useTranslation()
  const pictures = files.flatMap((file) => (file.thumbnail ? [{ file, src: file.thumbnail }] : []))
  const others = files.filter((file) => !file.thumbnail)

  if (files.length === 0) return null

  return (
    <div className={styles.files}>
      {pictures.length > 0 && (
        <div className={styles.pictures}>
          {pictures.map(({ file, src }) => (
            <button
              key={file.id}
              type="button"
              className={styles.picture}
              aria-label={t('tracker.comments.openPicture', { name: file.name })}
              onClick={() => onOpen(file)}>
              <img className={styles.pictureImage} src={src} alt="" />
            </button>
          ))}
        </div>
      )}
      {others.length > 0 && (
        <div className={styles.chips}>
          {others.map((file) => (
            <span key={file.id} className={styles.fileChip} data-case={letterCase(file.name)}>
              <FileIcon path={file.name} kind="file" size="sm" tone="inherit" />
              <span className={styles.fileName}>{file.name}</span>
              <span
                className={styles.fileSize}
                data-align-ignore="size follows the file name baseline: labels of one row share it (ADR 0184)">
                {formatBytes(file.size)}
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
