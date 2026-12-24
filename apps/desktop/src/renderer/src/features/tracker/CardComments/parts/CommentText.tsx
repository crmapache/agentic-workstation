import { Suspense } from 'react'

import styles from '../CardComments.module.scss'
import { CardDescription } from '../../CardModal/parts/CardDescription'
import type { ConversationTextProps } from '../../../../state/conversation-log.context'
import { useConversationLog } from '../../../../state/conversation-log.context'

/**
 * В комментариях и решениях бывают готовые письма и код. Разметку и копирование целого
 * блока берём из чата. Пока он загружается, текст уже можно читать, как описание задачи.
 */
export const CommentText = ({ text }: ConversationTextProps) => {
  const log = useConversationLog()
  const fallback = <CardDescription text={text} />

  if (!log) return fallback

  return (
    <div className={styles.commentText}>
      <Suspense fallback={fallback}>
        <log.Text text={text} />
      </Suspense>
    </div>
  )
}
