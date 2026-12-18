import { CircleDot, CircleCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'

import type { CommentStatusProps } from '../CardComments.types'
import { useDueLabel } from '../../tracker.hooks'
import { dueTone } from '../../tracker.utils'

/**
 * Метка пункта в шапке комментария (ADR 0237): открытый - со сроком проверки тем же тоном, что
 * срок карточки (просрочен - красным, сегодня - акцентом), без срока - словом «Open»; решённый -
 * «Resolved». У записи лога метки нет.
 */
export const CommentStatus = ({ comment, today }: CommentStatusProps) => {
  const { t } = useTranslation()
  const dueLabel = useDueLabel(comment.due, today)

  if (comment.status === 'resolved') {
    return (
      <Badge size="sm" variant="soft" tone="success" icon={CircleCheck}>
        {t('tracker.comments.resolved')}
      </Badge>
    )
  }

  if (comment.status !== 'open') return null

  return (
    <Badge
      size="sm"
      variant="soft"
      tone={comment.due ? dueTone(comment.due, today, false) : 'info'}
      icon={CircleDot}
      iconLabel={t('tracker.comments.open')}>
      {comment.due ? dueLabel : t('tracker.comments.open')}
    </Badge>
  )
}
