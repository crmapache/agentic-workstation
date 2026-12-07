import { useTranslation } from 'react-i18next'

import { SECRET_LIMITS } from '@shared/secrets'

import { TextArea } from '@agentic-workstation/ui/TextArea'

import { CODE_FIELDS } from '../EntryForm.constants'
import type { EntryFormPartProps } from '../EntryForm.types'

/**
 * Сайты входа, по одному на строку: пароль уходит только на их страницы. Не адрес - ошибка под
 * полем сразу, отказ главного процесса - там же после сохранения.
 */
export const SitesField = ({ form }: EntryFormPartProps) => {
  const { t } = useTranslation()
  const { state, problems, error } = form
  const sitesError =
    problems.badSites.length > 0
      ? t('vault.form.errors.badSites', { sites: problems.badSites.join(', ') })
      : error && CODE_FIELDS[error] === 'sites'
        ? t(`vault.codes.${error}`)
        : undefined

  return (
    <TextArea
      label={t('vault.form.sites')}
      placeholder={t('vault.form.sitesPlaceholder')}
      value={state.sites}
      maxLength={SECRET_LIMITS.url * SECRET_LIMITS.urls}
      error={sitesError}
      onChange={(sites) => form.patch({ sites })}
    />
  )
}
