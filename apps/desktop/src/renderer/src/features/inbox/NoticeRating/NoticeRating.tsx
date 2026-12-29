import { useTranslation } from 'react-i18next'

import type { InboxRating } from '@shared/inbox'
import { INBOX_RATINGS } from '@shared/inbox'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import { useInboxActions } from '../inbox.actions'
import { RATING_ICONS } from './NoticeRating.constants'
import type { NoticeRatingProps } from './NoticeRating.types'

/**
 * Палец вверх и вниз (ADR 0308): стоило ли это уведомление показывать. Выбранный нажат, второе
 * нажатие снимает оценку. Ничего не закрывает и не глушит: по оценкам человек потом просит ИИ
 * настроить уведомления. У напоминания, чей срок не пришёл, оценивать нечего.
 */
export const NoticeRating = ({ item }: NoticeRatingProps) => {
  const { t } = useTranslation()
  const { rate } = useInboxActions()

  if (!item.arrivedAt) return null

  const handleRate = (rating: InboxRating) => () =>
    void rate(item.id, item.rating === rating ? null : rating)

  return (
    <>
      {INBOX_RATINGS.map((rating) => (
        <IconButton
          key={rating}
          icon={RATING_ICONS[rating]}
          size="sm"
          label={t(`inbox.rating.${rating}`)}
          active={item.rating === rating}
          onClick={handleRate(rating)}
        />
      ))}
    </>
  )
}
