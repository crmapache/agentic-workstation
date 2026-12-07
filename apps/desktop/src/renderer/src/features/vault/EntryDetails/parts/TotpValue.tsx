import { useTranslation } from 'react-i18next'

import styles from '../EntryDetails.module.scss'
import type { TotpValueProps } from '../EntryDetails.types'
import { totpLabel } from '../EntryDetails.utils'
import { secondsLeft } from '../../vault.utils'
import { useNow } from '../../../../lib/now.hooks'

/** Открытый код 2FA и сколько секунд он ещё верен; истёк - строка снова прячет его сама. */
export const TotpValue = ({ code, validUntil }: TotpValueProps) => {
  const { t } = useTranslation()
  const now = useNow(true, 1000)

  return (
    <span className={styles.totp}>
      <span className={styles.secret}>{totpLabel(code)}</span>
      <span className={styles.aside}>
        {t('vault.rows.validFor', { count: secondsLeft(validUntil, now) })}
      </span>
    </span>
  )
}
