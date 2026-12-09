import { useTranslation } from 'react-i18next'

import styles from '../EntryDetails.module.scss'
import type { EntryRowsProps } from '../EntryDetails.types'
import { CopyAction } from './CopyAction'
import { DetailRow } from './DetailRow'
import { SecretRow } from './SecretRow'

/**
 * Всё, кроме входа, своей рамкой под ним: переменные окружения, свои поля и заметка. Скрытое -
 * точками с «глазом», открытое - словами с копией.
 */
export const OtherRows = ({ entry, values }: EntryRowsProps) => {
  const { t } = useTranslation()
  const copyLabel = t('vault.actions.copy')

  return (
    <div className={styles.rows}>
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
  )
}
