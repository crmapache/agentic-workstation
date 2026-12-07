import { useTranslation } from 'react-i18next'

import styles from '../EntryModal.module.scss'
import type { FooterNoticeProps } from '../EntryModal.types'
import { secondsLeft } from '../../vault.utils'
import { useNow } from '../../../../lib/now.hooks'

/**
 * Строка в подвале окна записи: секрет в буфере и через сколько секунд буфер очистится, или
 * почему не вышло. Отсчёт кончился - строка уходит сама.
 */
export const FooterNotice = ({ notice }: FooterNoticeProps) => {
  const { t } = useTranslation()
  const now = useNow(notice.kind === 'copied', 1000)

  if (notice.kind === 'failed') {
    return <p className={styles.failure}>{t(`vault.codes.${notice.code}`)}</p>
  }

  const seconds = secondsLeft(notice.clearsAt, now)

  return seconds > 0 ? (
    <p className={styles.notice}>{t('vault.entry.copied', { count: seconds })}</p>
  ) : null
}
