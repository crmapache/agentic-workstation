import { Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SECRET_LIMITS } from '@shared/secrets'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Section } from '@agentic-workstation/ui/Section'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../EntryForm.module.scss'
import type { EntryFormPartProps } from '../EntryForm.types'
import { SecretInput } from './SecretInput'

/**
 * Переменные окружения записи ключей API: имя как в оболочке (OPENAI_API_KEY) и значение-секрет.
 * ИИ передаёт их команде по имени, не видя значений.
 */
export const EnvVars = ({ form }: EntryFormPartProps) => {
  const { t } = useTranslation()
  const { vars } = form.state

  return (
    <Section
      size="sm"
      title={t('vault.form.vars')}
      actions={
        <Button
          size="sm"
          variant="ghost"
          icon={Plus}
          disabled={vars.length >= SECRET_LIMITS.vars}
          onClick={form.addVar}>
          {t('vault.form.addVar')}
        </Button>
      }>
      {vars.length > 0 && (
        <div className={styles.list}>
          {vars.map((one) => {
            const problem = form.problems.vars[one.id]

            return (
              <div key={one.id} className={styles.item}>
                <div className={styles.itemRow}>
                  <div className={styles.itemName}>
                    <TextField
                      label={t('vault.form.varName')}
                      hideLabel
                      placeholder={t('vault.form.varNamePlaceholder')}
                      value={one.name}
                      maxLength={SECRET_LIMITS.fieldName}
                      onChange={(name) => form.setVar(one.id, { name })}
                    />
                  </div>
                  <div className={styles.itemValue}>
                    <SecretInput
                      label={t('vault.form.varValue')}
                      hideLabel
                      state={{ text: one.text, removed: false }}
                      filled={one.filled}
                      placeholder={t('vault.form.varValue')}
                      maxLength={SECRET_LIMITS.fieldValue}
                      onLoad={one.filled ? () => form.load(`var:${one.id}`) : undefined}
                      onChange={({ text }) => form.setVar(one.id, { text })}
                    />
                  </div>
                  <IconButton
                    icon={Trash2}
                    label={t('vault.form.removeVar')}
                    onClick={() => form.removeVar(one.id)}
                  />
                </div>
                {problem && <p className={styles.error}>{t(`vault.form.errors.${problem}`)}</p>}
              </div>
            )
          })}
        </div>
      )}
    </Section>
  )
}
