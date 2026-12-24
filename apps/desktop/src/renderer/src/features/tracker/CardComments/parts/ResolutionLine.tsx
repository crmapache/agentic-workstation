import { CircleCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useCommentWords } from '../CardComments.hooks'
import styles from '../CardComments.module.scss'
import type { ResolutionLineProps } from '../CardComments.types'
import { CommentText } from './CommentText'

/**
 * Строка решения под решённым пунктом (ADR 0237). Ответ сохраняет разметку комментария,
 * а сам пункт остаётся в логе на своём месте.
 */
export const ResolutionLine = ({ resolution }: ResolutionLineProps) => {
  const { t } = useTranslation()
  const words = useCommentWords()

  return (
    <div className={styles.resolution}>
      <p className={styles.resolutionHead}>
        <CircleCheck className={styles.resolutionIcon} aria-hidden />
        <span className={styles.resolutionWho}>
          {t('tracker.comments.resolvedBy', {
            who: words.author(resolution.by),
            when: words.moment(resolution.at),
          })}
        </span>
      </p>
      {resolution.text && <CommentText text={resolution.text} />}
    </div>
  )
}
