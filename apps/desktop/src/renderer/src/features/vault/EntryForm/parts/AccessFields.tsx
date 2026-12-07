import { useTranslation } from 'react-i18next'

import { SECRET_ACCESS } from '@shared/secrets'

import { ChoiceField } from '@agentic-workstation/ui/ChoiceField'

import { SECRET_SCOPES } from '../EntryForm.constants'
import styles from '../EntryForm.module.scss'
import type { EntryFormProps } from '../EntryForm.types'

/**
 * Доступ ИИ к записи и где она видна - рядом, внизу формы. В Home выбора места нет: всё, что
 * заведено в нём, и так видно во всех проектах.
 */
export const AccessFields = ({ form, isHome }: EntryFormProps) => {
  const { t } = useTranslation()
  const { state } = form

  const handleAccess = (value: string) => {
    const access = SECRET_ACCESS.find((one) => one === value)

    if (access) form.patch({ access })
  }

  const handleScope = (value: string) => {
    const scope = SECRET_SCOPES.find((one) => one === value)

    if (scope) form.patch({ scope })
  }

  return (
    <div className={styles.row}>
      <div className={styles.grow}>
        <ChoiceField
          label={t('vault.form.access')}
          value={state.access}
          options={SECRET_ACCESS.map((access) => ({
            value: access,
            label: t(`vault.access.${access}`),
            description: t(`vault.accessHints.${access}`),
          }))}
          onPick={handleAccess}
        />
      </div>
      {!isHome && (
        <div className={styles.grow}>
          <ChoiceField
            label={t('vault.form.scope')}
            value={state.scope}
            options={SECRET_SCOPES.map((scope) => ({
              value: scope,
              label: t(`vault.scopes.${scope}`),
              description: t(`vault.scopeHints.${scope}`),
            }))}
            onPick={handleScope}
          />
        </div>
      )}
    </div>
  )
}
