import { useTranslation } from 'react-i18next'

import { SECRET_ACCESS } from '@shared/secrets'

import { ChoiceField } from '@agentic-workstation/ui/ChoiceField'

import { NO_FOLDER, SECRET_SCOPES } from '../EntryForm.constants'
import styles from '../EntryForm.module.scss'
import type { EntryFormProps } from '../EntryForm.types'

/**
 * Доступ ИИ к записи, где она видна и папка - рядом, внизу формы. В Home выбора места нет: всё,
 * что заведено в нём, и так видно во всех проектах. Папка - из папок выбранного раздела; другой
 * раздел снимает папку, а без папок в разделе выбирать нечего - поля нет.
 */
export const AccessFields = ({ form, isHome, folders }: EntryFormProps) => {
  const { t } = useTranslation()
  const { state } = form
  const own = folders.filter((folder) => folder.scope === state.scope)

  const handleAccess = (value: string) => {
    const access = SECRET_ACCESS.find((one) => one === value)

    if (access) form.patch({ access })
  }

  const handleScope = (value: string) => {
    const scope = SECRET_SCOPES.find((one) => one === value)

    if (scope && scope !== state.scope) form.patch({ scope, folder: null })
  }

  const handleFolder = (value: string) => form.patch({ folder: value === NO_FOLDER ? null : value })

  return (
    <div className={styles.row}>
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
      {!isHome && (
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
      )}
      {own.length > 0 && (
        <ChoiceField
          label={t('vault.form.folder')}
          value={state.folder ?? NO_FOLDER}
          options={[
            { value: NO_FOLDER, label: t('vault.form.noFolder') },
            ...own.map((folder) => ({ value: folder.id, label: folder.name })),
          ]}
          onPick={handleFolder}
        />
      )}
    </div>
  )
}
