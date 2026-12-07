import { useTranslation } from 'react-i18next'

import { SECRET_LIMITS } from '@shared/secrets'

import { TextField } from '@agentic-workstation/ui/TextField'

import { CODE_FIELDS } from '../EntryForm.constants'
import styles from '../EntryForm.module.scss'
import type { EntryFormPartProps } from '../EntryForm.types'
import { SecretInput } from './SecretInput'

/**
 * Вход на сайт одним рядом: логин, пароль с генератором и секрет 2FA. Код 2FA считает главный
 * процесс, окно видит только код. Сайты входа - SitesField, рядом с заметкой: многострочное
 * поле в ряду с однострочными оставило бы дыру под ними.
 */
export const LoginFields = ({ form }: EntryFormPartProps) => {
  const { t } = useTranslation()
  const { state, error } = form
  const totpError = error && CODE_FIELDS[error] === 'totp' ? t(`vault.codes.${error}`) : null

  return (
    <div className={styles.row}>
      <TextField
        label={t('vault.form.username')}
        value={state.username}
        maxLength={SECRET_LIMITS.username}
        onChange={(username) => form.patch({ username })}
      />
      <SecretInput
        label={t('vault.form.password')}
        state={state.password}
        filled={state.saved.password}
        maxLength={SECRET_LIMITS.password}
        generate
        removable
        onLoad={() => form.load('password')}
        onChange={(value) => form.setSecret('password', value)}
      />
      <div className={styles.stack}>
        <SecretInput
          label={t('vault.form.totp')}
          state={state.totp}
          filled={state.saved.totp}
          placeholder={t('vault.form.totpPlaceholder')}
          maxLength={SECRET_LIMITS.totp}
          removable
          onChange={(value) => form.setSecret('totp', value)}
        />
        {totpError && <p className={styles.error}>{totpError}</p>}
      </div>
    </div>
  )
}
