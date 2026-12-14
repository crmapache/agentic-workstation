import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'

import styles from '../SearchWindow.module.scss'
import type { SearchErrorProps } from '../SearchWindow.types'

/**
 * Плашка над списком, когда поиск упал (Notice, ADR 0212): подпись «Failed» первым словом, фраза
 * - иногда словами самого CLI (вход, лимит), и повтор в тоне плашки.
 */
export const SearchError = ({ text, onRetry }: SearchErrorProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.error}>
      <Notice
        tone="danger"
        role="alert"
        label={t('agentPanel.search.failedLabel')}
        actions={
          <Button variant="tinted" size="sm" onClick={onRetry}>
            {t('agentPanel.search.retry')}
          </Button>
        }>
        {text}
      </Notice>
    </div>
  )
}
