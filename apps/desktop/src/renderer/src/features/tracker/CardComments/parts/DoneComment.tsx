import { Paperclip, CircleCheck } from 'lucide-react'

import { commentLine } from '@agentic-workstation/feed-rules/comment-line'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Disclosure } from '@agentic-workstation/ui/Disclosure'

import { useCommentWords } from '../CardComments.hooks'
import styles from '../CardComments.module.scss'
import type { DoneCommentProps } from '../CardComments.types'

/**
 * Сделанная запись лога - одной строкой с галочкой: первая фраза, файлы и когда (ADR 0298). Комментарий -
 * одна мысль, и строки хватает, чтобы понять, что случилось; целиком и с меню он раскрывается по нажатию.
 */
export const DoneComment = ({ comment, expanded, onToggle, children }: DoneCommentProps) => {
  const words = useCommentWords()
  const line = commentLine(comment.text) || (comment.files[0]?.name ?? '')
  const when = words.moment(comment.createdAt)

  return (
    <div className={styles.done}>
      <Disclosure
        expanded={expanded}
        title={`${words.author(comment.author)} · ${when}`}
        onClick={onToggle}>
        <CircleCheck className={styles.doneIcon} aria-hidden />
        <span className={styles.doneLine} data-case={letterCase(line)}>
          {line}
        </span>
        {comment.files.length > 0 && (
          <span className={styles.doneFiles}>
            <Paperclip className={styles.doneIcon} aria-hidden />
            <span className={styles.doneMeta}>{comment.files.length}</span>
          </span>
        )}
        <span className={styles.doneMeta} data-case={letterCase(when)}>
          {when}
        </span>
      </Disclosure>
      {expanded && <div className={styles.doneBody}>{children}</div>}
    </div>
  )
}
