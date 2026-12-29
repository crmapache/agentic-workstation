import { useTranslation } from 'react-i18next'

import type { InboxItemWire } from '@agentic-workstation/remote-protocol/inbox-wire-types'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import { RATINGS } from '../../notices.constants'
import { ratingNow } from '../../notices.utils'
import { useCommand } from '../../../../state/commands.hooks'

/**
 * Палец вверх и вниз (ADR 0308), как в окне: выбранный нажат, второе нажатие снимает. Нажатый виден
 * сразу, не дожидаясь перечитанной ленты (updatedAt - когда она пришла): между ними - дорога до IDE
 * и обратно. IDE постарше оценок не знает - пальцев нет, как и у напоминания до его срока.
 */
export const NoticeRating = ({
  agentId,
  item,
  updatedAt,
}: {
  agentId: string
  item: InboxItemWire
  updatedAt: number
}) => {
  const { t } = useTranslation()
  const rate = useCommand(agentId, 'inbox.rate')

  if (item.rating === undefined || item.arrivedAt === 0) return null

  const shown = ratingNow(item.rating, rate, updatedAt)

  return (
    <>
      {RATINGS.map(({ rating, icon }) => (
        <IconButton
          key={rating}
          icon={icon}
          size="touch"
          label={t(`notices.rating.${rating}`)}
          active={shown === rating}
          disabled={rate.isPending}
          onClick={() => rate.mutate({ itemId: item.id, rating: shown === rating ? null : rating })}
        />
      ))}
    </>
  )
}
