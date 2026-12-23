import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AUTHOR_NAME_MAX } from '@shared/ide-prefs'

import { Card } from '@agentic-workstation/ui/Card'
import { TextField } from '@agentic-workstation/ui/TextField'

import rows from '../../SettingsDialog/SettingsDialog.module.scss'
import { SettingRow } from '../../SettingsDialog/parts/SettingRow'
import { useIdePrefs, useSetIdePrefs } from '../../../../state/ide-prefs.queries'

/** Как человек подписан в комментариях к своим страницам: гости видят это имя, а не почту. */
export const NameCard = () => {
  const { t } = useTranslation()
  const { authorName } = useIdePrefs()
  const save = useSetIdePrefs()
  const [draft, setDraft] = useState<string | null>(null)

  const handleBlur = () => {
    if (draft !== null && draft.trim() !== authorName) void save({ authorName: draft })
    setDraft(null)
  }

  return (
    <Card>
      <div className={rows.rows}>
        <SettingRow label={t('account.name.label')} description={t('account.name.hint')}>
          <TextField
            label={t('account.name.label')}
            hideLabel
            placeholder={t('account.name.placeholder')}
            maxLength={AUTHOR_NAME_MAX}
            value={draft ?? authorName}
            onChange={setDraft}
            onBlur={handleBlur}
            onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          />
        </SettingRow>
      </div>
    </Card>
  )
}
