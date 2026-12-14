import { useTranslation } from 'react-i18next'

import { NoteLine } from '@agentic-workstation/ui/NoteLine'

import { LIMIT_TICK_MS } from '../NoticeRow.constants'
import type { LimitRowProps } from '../NoticeRow.types'
import { resetClock, untilReset, limitWindow } from '../NoticeRow.utils'
import { useNow } from '../../../../lib/now.hooks'
import { useClockFormat } from '../../../../state/ide-prefs.queries'

/**
 * Limit / Extra usage: лимит кончился - не красным, ничего не сломалось. Ожидание сброса
 * уходит из ленты, как только сброс наступил: стоя дальше, строка говорила бы неправду.
 */
export const LimitRow = ({ item }: LimitRowProps) => {
  const { t } = useTranslation()
  const clockFormat = useClockFormat()
  const isWaiting = item.state === 'limit' && item.resetsAt > 0
  const now = useNow(isWaiting, LIMIT_TICK_MS)
  const left = item.resetsAt ? untilReset(item.resetsAt, now) : null
  const window = limitWindow(t, item)

  if (isWaiting && left === null) return null

  return (
    <NoteLine
      label={
        item.state === 'extra'
          ? t('agentPanel.notice.limit.extraLabel')
          : t('agentPanel.notice.limit.label')
      }
      tone="warning"
      meta={
        isWaiting && left
          ? t('agentPanel.notice.limit.resetAt', {
              clock: resetClock(item.resetsAt, clockFormat),
              left,
            })
          : undefined
      }>
      {item.state === 'extra'
        ? window
          ? t('agentPanel.notice.limit.extraNamed', { window })
          : t('agentPanel.notice.limit.extra')
        : window
          ? t('agentPanel.notice.limit.waitingNamed', { window })
          : t('agentPanel.notice.limit.waiting')}
    </NoteLine>
  )
}
