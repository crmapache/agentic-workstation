import { useTranslation } from 'react-i18next'

import type { InboxItemWire } from '@agentic-workstation/remote-protocol/inbox-wire-types'
import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../NoticeScreen.module.scss'
import { isOpen, outcomeOf } from '../../notices.utils'
import { momentText } from '../../../../lib/time.utils'

/**
 * Шапка уведомления: заголовок, где и от кого, когда, и состояние метками - новое, тихое, ход
 * запуска кнопки run, чем закрыто; закрытое уборкой ИИ (ADR 0290) - ещё и почему.
 */
export const NoticeHead = ({
  item,
  now,
  offset,
}: {
  item: InboxItemWire
  now: number
  offset: number
}) => {
  const { t } = useTranslation()
  const outcome = outcomeOf(item)
  const outcomeText =
    outcome.kind === 'word'
      ? t(`notices.outcomes.${outcome.key}`, { defaultValue: outcome.key })
      : outcome.kind === 'action'
        ? t(`notices.actions.${outcome.key}`, { defaultValue: outcome.key })
        : outcome.text
  const from = item.source && item.source !== item.title ? item.source : ''
  const where = [item.project?.name, from].filter(Boolean).join(' · ')

  return (
    <div className={styles.head}>
      <h2 className={styles.title}>
        {item.title || t(`notices.kinds.${item.kind}`, { defaultValue: t('notices.notice') })}
      </h2>
      {where && <p className={styles.where}>{where}</p>}
      <div className={styles.meta}>
        <span>{momentText(item.arrivedAt - offset, now)}</span>
        {isOpen(item) && item.readAt === 0 && (
          <Badge tone="accent" variant="soft">
            {t('notices.unread')}
          </Badge>
        )}
        {item.level === 'quiet' && <Badge variant="soft">{t('notices.quiet')}</Badge>}
        {item.progress && (
          <Badge variant="status" tone={item.progress.state === 'failed' ? 'danger' : 'accent'}>
            {t(`notices.progress.${item.progress.state}`, { defaultValue: item.progress.state })}
          </Badge>
        )}
        {!isOpen(item) && (
          <Badge variant="status">{t('notices.closedWith', { outcome: outcomeText })}</Badge>
        )}
      </div>
      {item.tidied?.reason && <p className={styles.where}>{item.tidied.reason}</p>}
    </div>
  )
}
