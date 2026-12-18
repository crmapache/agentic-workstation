import { X, CloudUpload } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Spinner } from '@agentic-workstation/ui/Spinner'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../CardComments.module.scss'
import type { CommentPictureProps } from '../CardComments.types'
import { useTrackerFilePreview } from '../../../../state/tracker.queries'
import { useActiveProject } from '../../../../state/workspace.queries'

/**
 * Картинка комментария превью: скриншот видно, не открывая. Нажатие - крупно (Lightbox).
 * Картинку с другого компьютера главный процесс скачивает по первому взгляду; ещё не доехавшая
 * - значком облака с подписью, а не вечной крутилкой.
 */
export const CommentPicture = ({ file, onOpen, onRemove }: CommentPictureProps) => {
  const { t } = useTranslation()
  const project = useActiveProject()
  const pending = file.state === 'pending'
  const preview = useTrackerFilePreview(project, file.id, false, !pending)
  const src = preview.data?.data ?? null

  return (
    <span className={styles.picture}>
      <Tooltip label={pending ? t('tracker.comments.pending') : file.name}>
        <button
          type="button"
          className={styles.pictureOpen}
          aria-label={t('tracker.comments.openPicture', { name: file.name })}
          disabled={pending || !src}
          onClick={onOpen}>
          {src ? (
            <img className={styles.pictureImage} src={src} alt={file.name} />
          ) : pending || (preview.isFetched && !src) ? (
            <CloudUpload className={styles.pictureMark} aria-hidden />
          ) : (
            <Spinner size="sm" label={t('tracker.comments.pictureLoading')} />
          )}
        </button>
      </Tooltip>
      {onRemove && (
        <span className={styles.pictureRemove}>
          <IconButton
            icon={X}
            size="xs"
            label={t('tracker.comments.removeFile', { name: file.name })}
            onClick={onRemove}
          />
        </span>
      )}
    </span>
  )
}
