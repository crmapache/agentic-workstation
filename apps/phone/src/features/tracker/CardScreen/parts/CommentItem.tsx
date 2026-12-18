import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import type {
  ClockFormatWire,
  TrackerFileWire,
  TrackerCommentWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'

import styles from '../CardScreen.module.scss'
import type { CommentWords } from '../CardScreen.types'
import { Markdown } from '../../../../shell/Markdown/Markdown'
import { CommentFiles } from './CommentFiles'
import { CommentStatus } from './CommentStatus'
import { ResolutionLine } from './ResolutionLine'

/**
 * Запись лога карточки, как в окне: кто написал (и откуда агент) и когда (правили - с пометкой),
 * метка пункта (ADR 0237), текст разметкой и файлы. Решённый пункт тише и со строкой решения под
 * ним, но на своём месте в логе. Только чтение: править, решать и удалять - в IDE.
 */
export const CommentItem = ({
  comment,
  words,
  today,
  clock,
  onOpen,
}: {
  comment: TrackerCommentWire
  words: CommentWords
  today: string
  clock: ClockFormatWire
  onOpen: (file: TrackerFileWire) => void
}) => {
  const { t } = useTranslation()
  const author = words.author(comment.author, comment.via)
  const when = words.moment(comment.createdAt)
  const hasBody = comment.text !== '' || comment.files.length > 0

  return (
    <article className={clsx(styles.comment, comment.status === 'resolved' && styles.resolved)}>
      <header className={styles.commentHead} data-case={letterCase(author)}>
        <span className={styles.author}>{author}</span>
        <span className={styles.when}>
          {comment.editedAt === null ? when : t('tracker.comments.edited', { when })}
        </span>
        <CommentStatus comment={comment} today={today} clock={clock} />
      </header>
      {hasBody && (
        <div className={styles.commentBody}>
          {comment.text && <Markdown text={comment.text} />}
          <CommentFiles files={comment.files} onOpen={onOpen} />
        </div>
      )}
      {comment.resolution && <ResolutionLine resolution={comment.resolution} words={words} />}
    </article>
  )
}
