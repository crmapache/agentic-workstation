import type { ReactNode } from 'react'
import { Paperclip, CircleCheck } from 'lucide-react'

import { commentLine } from '@agentic-workstation/feed-rules/comment-line'
import type { TrackerCommentWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Disclosure } from '@agentic-workstation/ui/Disclosure'

import styles from '../CardScreen.module.scss'
import type { CommentWords } from '../CardScreen.types'

/**
 * Сделанная запись лога - одной строкой с галочкой, как в окне (ADR 0298): первая фраза, файлы и когда;
 * целиком раскрывается по нажатию.
 */
export const DoneComment = ({
  comment,
  words,
  expanded,
  onToggle,
  children,
}: {
  comment: TrackerCommentWire
  words: CommentWords
  expanded: boolean
  onToggle: () => void
  children: ReactNode
}) => {
  const line = commentLine(comment.text) || (comment.files[0]?.name ?? '')
  const when = words.moment(comment.createdAt)

  return (
    <div className={styles.doneEntry}>
      <Disclosure expanded={expanded} size="touch" onClick={onToggle}>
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
      {expanded && children}
    </div>
  )
}
