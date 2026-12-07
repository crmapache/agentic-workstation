import { useTranslation } from 'react-i18next'

import { SECRET_LIMITS } from '@shared/secrets'

import { TextArea } from '@agentic-workstation/ui/TextArea'
import { TextField } from '@agentic-workstation/ui/TextField'

import { CODE_FIELDS } from '../EntryForm.constants'
import styles from '../EntryForm.module.scss'
import type { EntryFormPartProps } from '../EntryForm.types'
import { SecretInput } from './SecretInput'

/**
 * Вход на сайт: сайты (по одному на строку - пароль уходит только на их страницы), логин,
 * пароль с генератором и секрет 2FA. Код 2FA считает главный процесс, окно видит только код.
 */
export const LoginFields = ({ form }: EntryFormPartProps) => {
  const { t } = useTranslation()
  const { state, problems, error } = form
  const codeOn = (field: 'sites' | 'totp') =>
    error && CODE_FIELDS[error] === field ? t(`vault.codes.${error}`) : null
  const sitesError =
    problems.badSites.length > 0
      ? t('vault.form.errors.badSites', { sites: problems.badSites.join(', ') })
      : codeOn('sites')
  const totpError = codeOn('totp')

  return (
    <>
      <TextArea
        label={t('vault.form.sites')}
        placeholder={t('vault.form.sitesPlaceholder')}
        value={state.sites}
        maxLength={SECRET_LIMITS.url * SECRET_LIMITS.urls}
        error={sitesError ?? undefined}
        onChange={(sites) => form.patch({ sites })}
      />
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
    </>
  )
}
