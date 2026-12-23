import { useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { isPictureFile } from '@shared/tracker-comments'
import type { TrackerFile } from '@shared/tracker-comments'

import { Lightbox } from '@agentic-workstation/ui/Lightbox'

import styles from '../CardComments.module.scss'
import type { CommentFilesProps } from '../CardComments.types'
import { invoke } from '../../../../lib/ipc'
import { useTrackerFilePreview } from '../../../../state/tracker.queries'
import { useActiveProject } from '../../../../state/workspace.queries'
import { CommentFileChip } from './CommentFileChip'
import { CommentPicture } from './CommentPicture'

/**
 * Файлы комментария: картинки - превью рядом (крупно - Lightbox по нажатию), остальное -
 * плашками, которые открывают файл своей программой. onRemove - правка комментария: у каждого
 * файла крестик.
 */
export const CommentFiles = ({ files, onRemove }: CommentFilesProps) => {
  const { t } = useTranslation()
  const project = useActiveProject()
  const [shown, setShown] = useState<string | null>(null)
  const whole = useTrackerFilePreview(project, shown ?? '', true, shown !== null)
  // От картинки, удалённой навсегда, осталось только имя: ей место среди плашек.
  const isShown = (file: TrackerFile) => isPictureFile(file) && file.state !== 'erased'
  const pictures = files.filter(isShown)
  const others = files.filter((file) => !isShown(file))
  const shownFile = files.find((file) => file.id === shown)
  // Почему свои файлы не уходят в облако - строкой под файлами, по одной на причину.
  const problems = [...new Set(files.flatMap((file) => (file.problem ? [file.problem] : [])))]
  const handleOpen = (fileId: string) => {
    if (project) void invoke('tracker:openFile', { projectId: project.id, fileId, reveal: false })
  }

  if (files.length === 0) return null

  return (
    <div className={styles.files}>
      {pictures.length > 0 && (
        <div className={styles.pictures}>
          {pictures.map((file) => (
            <CommentPicture
              key={file.id}
              file={file}
              onOpen={() => setShown(file.id)}
              onRemove={onRemove && (() => onRemove(file.id))}
            />
          ))}
        </div>
      )}
      {others.length > 0 && (
        <div className={styles.chips}>
          {others.map((file) => (
            <CommentFileChip
              key={file.id}
              file={file}
              onOpen={() => handleOpen(file.id)}
              onRemove={onRemove && (() => onRemove(file.id))}
            />
          ))}
        </div>
      )}
      {problems.map((problem) => (
        <p key={problem} className={styles.fileProblem}>
          <TriangleAlert className={styles.fileProblemIcon} aria-hidden />
          <span className={styles.fileProblemText}>{t(`tracker.comments.problem.${problem}`)}</span>
        </p>
      ))}
      {shownFile && (
        <Lightbox
          open
          src={whole.data?.data ?? null}
          alt={shownFile.name}
          loadingLabel={t('tracker.comments.pictureLoading')}
          error={whole.isFetched && !whole.data ? t('tracker.comments.pictureMissing') : undefined}
          closeLabel={t('common.close')}
          onClose={() => setShown(null)}
        />
      )}
    </div>
  )
}
