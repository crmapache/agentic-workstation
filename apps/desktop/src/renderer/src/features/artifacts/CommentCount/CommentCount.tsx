import clsx from 'clsx'
import { MessageSquare } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from './CommentCount.module.scss'
import type { CommentCountProps } from './CommentCount.types'

/** Открытые комментарии страницы: цветом акцента - когда есть новые слова гостей. */
export const CommentCount = ({ count, isFresh }: CommentCountProps) => {
  const { t } = useTranslation()

  if (count === 0) return null

  return (
    <Tooltip label={t(isFresh ? 'artifacts.comments.fresh' : 'artifacts.comments.open')}>
      <span className={clsx(styles.count, isFresh && styles.fresh)}>
        <MessageSquare className={styles.icon} aria-hidden />
        <span className={styles.number}>{count}</span>
      </span>
    </Tooltip>
  )
}
