import { X, RotateCw, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Notice } from '@agentic-workstation/ui/Notice'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../SortNotice.module.scss'
import type { SortFailedProps } from '../SortNotice.types'

/**
 * Не отсортировано: причина, слова провайдеров, Try again и крестик. В узком дне фраза встала бы
 * столбиком по слову - там два слова и кнопки знаками, а причина целиком - в подсказке.
 */
export const SortFailed = ({ failure, compact, onRetry, onClose }: SortFailedProps) => {
  const { t } = useTranslation()
  const reason = t(`tracker.sorting.failures.${failure.error}`)

  if (compact) {
    return (
      <Notice
        tone="danger"
        role="alert"
        actions={
          <>
            <IconButton
              icon={RotateCw}
              label={t('tracker.sorting.retry')}
              size="sm"
              variant="tinted"
              onClick={onRetry}
            />
            <IconButton
              icon={X}
              label={t('common.close')}
              size="sm"
              variant="tinted"
              onClick={onClose}
            />
          </>
        }>
        <Tooltip label={[reason, failure.detail].filter(Boolean).join('\n')} placement="top">
          <span aria-hidden data-align-ignore="Кнопки стоят строкой ниже подписи, а не рядом">
            {t('tracker.sorting.failedShort')}
          </span>
          <span className={styles.reason}>{reason}</span>
        </Tooltip>
      </Notice>
    )
  }

  return (
    <Notice
      tone="danger"
      role="alert"
      icon={TriangleAlert}
      detail={
        failure.detail && (
          <Tooltip label={failure.detail} placement="top">
            <span className={styles.detail}>{failure.detail}</span>
          </Tooltip>
        )
      }
      actionsBelow
      actions={
        <Button variant="tinted" size="sm" onClick={onRetry}>
          {t('tracker.sorting.retry')}
        </Button>
      }
      closeLabel={t('common.close')}
      onClose={onClose}>
      {reason}
    </Notice>
  )
}
