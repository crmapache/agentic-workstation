import { useTranslation } from 'react-i18next'

import styles from '../HarnessView.module.scss'
import type { SyncNoticeProps } from '../HarnessView.types'

/** Чем кончился последний Sync, если не всё описалось: причина и что сделать. */
export const SyncNotice = ({ state }: SyncNoticeProps) => {
  const { t } = useTranslation()
  const { sync } = state

  if (sync.status !== 'failed') return null

  const text =
    sync.failure === 'provider'
      ? t('harness.sync.failed.provider')
      : sync.failure === 'answer'
        ? t('harness.sync.failed.answer', { count: sync.failed })
        : t('harness.sync.failed.partial', { count: sync.failed })

  return <p className={styles.warning}>{text}</p>
}
