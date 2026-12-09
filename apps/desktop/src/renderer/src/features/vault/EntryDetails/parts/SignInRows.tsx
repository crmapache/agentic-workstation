import { useTranslation } from 'react-i18next'

import styles from '../EntryDetails.module.scss'
import type { EntryRowsProps } from '../EntryDetails.types'
import { siteHref } from '../../vault.utils'
import { CopyAction } from './CopyAction'
import { DetailRow } from './DetailRow'
import { SecretRow } from './SecretRow'

/**
 * Вход записи своей рамкой над остальным: сайты, логин, пароль и код 2FA - всегда в этом порядке.
 * У записи-входа сайт, логин и пароль стоят и пустыми («Not set»), чтобы каждый был на своём месте.
 */
export const SignInRows = ({ entry, values }: EntryRowsProps) => {
  const { t } = useTranslation()
  const copyLabel = t('vault.actions.copy')
  const isLogin = entry.kind === 'login'
  const notSet = <span className={styles.muted}>{t('vault.rows.notSet')}</span>

  return (
    <div className={styles.rows}>
      {entry.urls.map((url, index) => {
        const href = siteHref(url)

        return (
          <DetailRow
            key={`${index}:${url}`}
            label={t('vault.rows.site')}
            actions={<CopyAction label={copyLabel} copy={() => url} />}>
            {href ? (
              <a className={styles.link} href={href} target="_blank" rel="noreferrer">
                {url}
              </a>
            ) : (
              <span className={styles.text}>{url}</span>
            )}
          </DetailRow>
        )
      })}
      {entry.urls.length === 0 && isLogin && (
        <DetailRow label={t('vault.rows.site')}>{notSet}</DetailRow>
      )}
      {entry.username ? (
        <DetailRow
          label={t('vault.rows.username')}
          actions={<CopyAction label={copyLabel} copy={() => entry.username} />}>
          <span className={styles.text}>{entry.username}</span>
        </DetailRow>
      ) : (
        isLogin && <DetailRow label={t('vault.rows.username')}>{notSet}</DetailRow>
      )}
      {entry.hasPassword ? (
        <SecretRow label={t('vault.rows.password')} target="password" values={values} />
      ) : (
        isLogin && <DetailRow label={t('vault.rows.password')}>{notSet}</DetailRow>
      )}
      {entry.hasTotp && <SecretRow label={t('vault.rows.totp')} target="totp" values={values} />}
    </div>
  )
}
