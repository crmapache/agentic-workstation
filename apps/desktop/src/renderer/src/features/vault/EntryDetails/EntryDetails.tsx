import { useTranslation } from 'react-i18next'

import { useSecretValues } from './EntryDetails.hooks'
import styles from './EntryDetails.module.scss'
import type { EntryDetailsProps } from './EntryDetails.types'
import { entryGroups } from './EntryDetails.utils'
import { OtherRows } from './parts/OtherRows'
import { RecentUses } from './parts/RecentUses'
import { SignInRows } from './parts/SignInRows'

/**
 * Запись на чтение: сверху своей рамкой вход (сайт, логин, пароль, 2FA - всегда в этом порядке),
 * под ним остальное (переменные, свои поля, заметка), ниже - «Recent use». Открытое «глазом» живёт
 * здесь и пропадает, когда окно закрыли, перешли к правке или к другой записи.
 */
export const EntryDetails = ({ entry, onNotice }: EntryDetailsProps) => {
  const { t } = useTranslation()
  const values = useSecretValues(entry.id, onNotice)
  const groups = entryGroups(entry)

  return (
    <div className={styles.details}>
      {!groups.signIn && !groups.other && <p className={styles.hint}>{t('vault.entry.empty')}</p>}
      {groups.signIn && <SignInRows entry={entry} values={values} />}
      {groups.other && <OtherRows entry={entry} values={values} />}
      <RecentUses entryId={entry.id} />
    </div>
  )
}
