import { useTranslation } from 'react-i18next'

import { Toast } from '@agentic-workstation/ui/Toast'

import { objectKey } from '../../lib/object-key'
import { useToastMore } from '../../lib/toast-more.hooks'
import { useActionNoticeStore } from '../../state/action-notice.store'
import { SUCCESS_NOTICE_MS } from './ActionNotice.constants'

/**
 * Итог действия человека в углу окна: git с тем, что ответил сам git, или почему не вышло
 * действие с файлами, чатом, git. Удачу, которую и так видно, действия не шлют (ADR 0179, 0220).
 * Успех уходит сам, неудача остаётся, пока её не закроют. Длинный ответ (отказ push, вывод хука)
 * свёрнут.
 */
export const ActionNotice = () => {
  const { t } = useTranslation()
  const notice = useActionNoticeStore((state) => state.notice)
  const dismiss = useActionNoticeStore((state) => state.dismiss)
  const more = useToastMore()

  if (!notice) return null

  return (
    <Toast
      key={objectKey(notice)}
      tone={notice.tone === 'danger' ? 'danger' : 'neutral'}
      title={notice.title}
      description={notice.details}
      more={more}
      close={{
        label: t('common.close'),
        onClose: dismiss,
        autoCloseMs: notice.tone === 'success' ? SUCCESS_NOTICE_MS : undefined,
      }}
    />
  )
}
