import { useTranslation } from 'react-i18next'

import { NoteLine } from '@agentic-workstation/ui/NoteLine'

import { RETRY_TICK_MS } from '../NoticeRow.constants'
import type { RetryRowProps } from '../NoticeRow.types'
import { retryText } from '../NoticeRow.utils'
import { formatDuration } from '../../panel.utils'
import { useNow } from '../../../../lib/now.hooks'

/** Retry: причина, попытка из скольких, отсчёт до следующей; потом - чем кончилось. */
export const RetryRow = ({ item }: RetryRowProps) => {
  const { t } = useTranslation()
  const now = useNow(item.pending, RETRY_TICK_MS)
  const left = Math.max(0, Math.ceil((item.retryAt - now) / 1000))
  const meta = item.pending
    ? left > 0
      ? t('agentPanel.notice.retry.retryingIn', { seconds: left })
      : t('agentPanel.notice.retry.retrying')
    : formatDuration(item.durationMs)

  return (
    <NoteLine
      label={t('agentPanel.notice.retry.label')}
      pending={item.pending}
      tone={item.outcome === 'failed' ? 'danger' : 'neutral'}
      meta={meta}>
      {retryText(t, item)}
    </NoteLine>
  )
}
