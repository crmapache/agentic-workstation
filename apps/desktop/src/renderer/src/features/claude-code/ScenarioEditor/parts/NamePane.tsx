import { useTranslation } from 'react-i18next'

import type { ScenarioScope } from '@shared/claude-scenarios'

import { Tabs } from '@amazing-ide/ui/Tabs'
import { TextField } from '@amazing-ide/ui/TextField'

import styles from '../ScenarioEditor.module.scss'
import type { NamePaneProps } from '../ScenarioEditor.types'

/**
 * Имя и полка. Полка - не настройка, а какой это файл: сохранение под другой полкой
 * переносит файл (это делает главный процесс), здесь меняется только draft.scope. Полки
 * репозитория нет, если нет его папки - тогда выбор молчит и объясняет почему.
 */
export const NamePane = ({ draft, canShare, onChange }: NamePaneProps) => {
  const { t } = useTranslation()
  const items = [
    {
      id: 'project' as const,
      label: t('claudeCode.scenarios.editor.inRepository'),
      hint: canShare ? undefined : t('claudeCode.scenarios.editor.name.noRepository'),
    },
    { id: 'user' as const, label: t('claudeCode.scenarios.editor.everyProject') },
  ]

  const handleScope = (scope: ScenarioScope) => {
    if (scope === 'project' && !canShare) return

    onChange((one) => ({ ...one, scope }))
  }

  return (
    <>
      <TextField
        label={t('claudeCode.scenarios.editor.name.label')}
        value={draft.name}
        placeholder={t('claudeCode.scenarios.editor.untitled')}
        onChange={(name) => onChange((one) => ({ ...one, name }))}
      />
      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t('claudeCode.scenarios.editor.name.keptIn')}</span>
        <div className={styles.addRow}>
          <Tabs
            label={t('claudeCode.scenarios.editor.name.keptIn')}
            items={items}
            value={draft.scope}
            onChange={handleScope}
          />
        </div>
        <p className={styles.note}>{t('claudeCode.scenarios.editor.name.keptNote')}</p>
      </div>
    </>
  )
}
