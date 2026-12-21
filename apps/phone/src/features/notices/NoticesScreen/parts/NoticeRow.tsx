import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import type { InboxItemWire } from '@agentic-workstation/remote-protocol/inbox-wire-types'
import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../NoticesScreen.module.scss'
import { KIND_ICONS } from '../../notices.constants'
import { isOpen } from '../../notices.utils'
import { momentText } from '../../../../lib/time.utils'
import { ListRow } from '../../../../shell/ListRow/ListRow'

/**
 * Уведомление строкой: значок вида (тоном внимания - цветом), заголовок в две строки, проект, от
 * кого и когда. Непрочитанное открытое - меткой New, запуск кнопкой run - его ходом одним словом
 * (фраза целиком - на экране уведомления: в строке она выдавила бы заголовок); закрытое и тихое -
 * приглушены.
 */
export const NoticeRow = ({
  item,
  now,
  offset,
  onOpen,
}: {
  item: InboxItemWire
  now: number
  offset: number
  onOpen: () => void
}) => {
  const { t } = useTranslation()
  const Icon = KIND_ICONS[item.kind] ?? KIND_ICONS['message']
  const open = isOpen(item)
  const loud = open && item.level === 'attention'
  const from = item.source && item.source !== item.title ? item.source : ''
  // Запланированное ещё не показано (ADR 0259): когда придёт - первым, это и есть его суть.
  const later = item.arrivedAt === 0
  const description = (
    later
      ? [
          t('notices.shows', { at: momentText((item.deliverAt ?? 0) - offset, now) }),
          item.project?.name,
          from,
        ]
      : [item.project?.name, from, momentText(item.arrivedAt - offset, now)]
  )
    .filter(Boolean)
    .join(' · ')

  return (
    <ListRow
      title={item.title || t(`notices.kinds.${item.kind}`, { defaultValue: t('notices.notice') })}
      description={description}
      leading={Icon && <Icon className={clsx(styles.kind, loud && styles.loud)} aria-hidden />}
      trailing={
        item.progress ? (
          <span
            className={styles.progress}
            data-align-ignore="status badge: its caps sit on the middle of the first title line (measured by geometry to 0.01 px); the dot is the centre of the same box, and labels of different size line up by caps, not baselines (ADR 0184)">
            <Badge variant="status" tone={item.progress.state === 'failed' ? 'danger' : 'accent'}>
              {t(`notices.progressShort.${item.progress.state}`, {
                defaultValue: item.progress.state,
              })}
            </Badge>
          </span>
        ) : (
          open &&
          !later &&
          item.readAt === 0 && (
            <Badge tone="accent" variant="soft">
              {t('notices.unread')}
            </Badge>
          )
        )
      }
      muted={!open || item.level === 'quiet'}
      wrap
      markFirstLine
      onClick={onOpen}
    />
  )
}
