import { CircleDot, CircleCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  ClockFormatWire,
  TrackerCommentWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'
import { Badge } from '@agentic-workstation/ui/Badge'

import { dueText, checkToneOf } from '../../../../lib/due.utils'

/**
 * Метка пункта в шапке комментария (ADR 0237), как в окне: открытый - сроком проверки тем же
 * тоном, что срок карточки (просрочен - красным, сегодня - акцентом), без срока - словом «Open»;
 * решённый - «Resolved». У записи лога и от IDE старше пунктов метки нет.
 */
export const CommentStatus = ({
  comment,
  today,
  clock,
}: {
  comment: TrackerCommentWire
  today: string
  clock: ClockFormatWire
}) => {
  const { t } = useTranslation()
  const due = comment.due ?? null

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
      tone={checkToneOf(due, today)}
      icon={CircleDot}
      iconLabel={due ? t('tracker.comments.open') : undefined}>
      {due ? dueText(t, due, today, clock) : t('tracker.comments.open')}
    </Badge>
  )
}
