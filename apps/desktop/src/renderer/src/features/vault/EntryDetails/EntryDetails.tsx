import { useTranslation } from 'react-i18next'

import { siteHref } from '../vault.utils'
import { useSecretValues } from './EntryDetails.hooks'
import styles from './EntryDetails.module.scss'
import type { EntryDetailsProps } from './EntryDetails.types'
import { CopyAction } from './parts/CopyAction'
import { DetailRow } from './parts/DetailRow'
import { RecentUses } from './parts/RecentUses'
import { SecretRow } from './parts/SecretRow'

/**
 * Запись на чтение: сайты ссылками, логин и открытые поля словами, секреты точками с «глазом» и
 * копией, под ними - «Recent use». Открытое «глазом» живёт здесь и пропадает, когда окно
 * закрыли, перешли к правке или к другой записи.
 */
export const EntryDetails = ({ entry, onNotice }: EntryDetailsProps) => {
  const { t } = useTranslation()
  const values = useSecretValues(entry.id, onNotice)
  const copyLabel = t('vault.actions.copy')
  const isEmpty =
    entry.urls.length === 0 &&
    !entry.username &&
    !entry.hasPassword &&
    !entry.hasTotp &&
    !entry.hasNote &&
    entry.fields.length === 0 &&
    entry.vars.length === 0

  return (
    <div className={styles.details}>
      {isEmpty ? (
        <p className={styles.hint}>{t('vault.entry.empty')}</p>
      ) : (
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
          {entry.username && (
            <DetailRow
              label={t('vault.rows.username')}
              actions={<CopyAction label={copyLabel} copy={() => entry.username} />}>
              <span className={styles.text}>{entry.username}</span>
            </DetailRow>
          )}
          {entry.hasPassword && (
            <SecretRow label={t('vault.rows.password')} target="password" values={values} />
          )}
          {entry.hasTotp && (
            <SecretRow label={t('vault.rows.totp')} target="totp" values={values} />
          )}
          {entry.vars.map((one) =>
            one.filled ? (
              <SecretRow
                key={one.id}
                label={one.name}
                monoLabel
                target={`var:${one.id}`}
                values={values}
              />
            ) : (
              <DetailRow key={one.id} label={one.name} monoLabel>
                <span className={styles.muted}>{t('vault.rows.notSet')}</span>
              </DetailRow>
            ),
          )}
          {entry.fields.map((field) =>
            field.hidden ? (
              <SecretRow
                key={field.id}
                label={field.name}
                target={`field:${field.id}`}
                values={values}
              />
            ) : (
              <DetailRow
                key={field.id}
                label={field.name}
                actions={<CopyAction label={copyLabel} copy={() => field.value} />}>
                <span className={styles.text}>{field.value}</span>
              </DetailRow>
            ),
          )}
          {entry.hasNote && (
            <SecretRow label={t('vault.rows.note')} target="note" values={values} multiline />
          )}
        </div>
      )}
      <RecentUses entryId={entry.id} />
    </div>
  )
}
