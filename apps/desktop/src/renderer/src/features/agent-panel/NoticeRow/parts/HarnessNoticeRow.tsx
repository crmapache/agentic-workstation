import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'

import { NoteLine } from '@agentic-workstation/ui/NoteLine'

import type { NoticeOf } from '../NoticeRow.types'

const KILOBYTE = 1024

/**
 * Строки о харнесе разговора (ADR 0319): он сменился с прошлого запуска, проектные инструкции не
 * влезли в предел Codex, хуки Codex ждут одобрения.
 */
export const HarnessNoticeRow = ({
  item,
}: {
  item: NoticeOf<'harness-changed' | 'instructions-cut' | 'hooks-waiting'>
}): ReactElement => {
  const { t } = useTranslation()
  const label = t('agentPanel.notice.harness.label')

  switch (item.code) {
    case 'harness-changed':
      return (
        <NoteLine label={label}>
          {t(
            item.detail === 'project'
              ? 'agentPanel.notice.harness.project'
              : 'agentPanel.notice.harness.full',
          )}
        </NoteLine>
      )
    case 'instructions-cut': {
      const [bytes = 0, limit = 0] = item.detail.split('/').map(Number)

      return (
        <NoteLine label={label} tone="warning">
          {t('agentPanel.notice.harness.cut', {
            size: Math.ceil(bytes / KILOBYTE),
            limit: Math.floor(limit / KILOBYTE),
          })}
        </NoteLine>
      )
    }
    case 'hooks-waiting':
      return (
        <NoteLine label={label} tone="warning">
          {t('agentPanel.notice.harness.hooks', { count: Number(item.detail) })}
        </NoteLine>
      )
  }
}
