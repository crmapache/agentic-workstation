import { Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SECRET_LIMITS } from '@shared/secrets'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Section } from '@agentic-workstation/ui/Section'
import { Switch } from '@agentic-workstation/ui/Switch'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../EntryForm.module.scss'
import type { EntryFormPartProps } from '../EntryForm.types'
import { SecretInput } from './SecretInput'

/**
 * Свои поля записи строками: имя, значение, «скрытое» и удалить. Скрытое - секрет, как пароль:
 * значение точками, сохранённое достаёт «глаз»; открытое ИИ видит словами.
 */
export const CustomFields = ({ form }: EntryFormPartProps) => {
  const { t } = useTranslation()
  const { fields } = form.state

  return (
    <Section
      size="sm"
      title={t('vault.form.fields')}
      actions={
        <Button
          size="sm"
          variant="ghost"
          icon={Plus}
          disabled={fields.length >= SECRET_LIMITS.fields}
          onClick={form.addField}>
          {t('vault.form.addField')}
        </Button>
      }>
      {fields.length > 0 && (
        <div className={styles.list}>
          {fields.map((field) => {
            const problem = form.problems.fields[field.id]
            const valueLabel = t('vault.form.fieldValue')
            const placeholder = field.filled && !field.text ? t('vault.form.unchanged') : valueLabel

            return (
              <div key={field.id} className={styles.item}>
                <div className={styles.itemRow}>
                  <div className={styles.itemName}>
                    <TextField
                      label={t('vault.form.fieldName')}
                      hideLabel
                      placeholder={t('vault.form.fieldName')}
                      value={field.name}
                      maxLength={SECRET_LIMITS.fieldName}
                      onChange={(name) => form.setField(field.id, { name })}
                    />
                  </div>
                  <div className={styles.itemValue}>
                    {field.hidden ? (
                      <SecretInput
                        label={valueLabel}
                        hideLabel
                        state={{ text: field.text, removed: false }}
                        filled={field.filled}
                        placeholder={valueLabel}
                        maxLength={SECRET_LIMITS.fieldValue}
                        onLoad={field.filled ? () => form.load(`field:${field.id}`) : undefined}
                        onChange={({ text }) => form.setField(field.id, { text })}
                      />
                    ) : (
                      <TextField
                        label={valueLabel}
                        hideLabel
                        placeholder={placeholder}
                        value={field.text}
                        maxLength={SECRET_LIMITS.fieldValue}
                        onChange={(text) => form.setField(field.id, { text })}
                      />
                    )}
                  </div>
                  <Switch
                    label={t('vault.form.fieldHidden')}
                    labelHidden
                    checked={field.hidden}
                    onChange={(hidden) => form.setField(field.id, { hidden })}
                  />
                  <IconButton
                    icon={Trash2}
                    label={t('vault.form.removeField')}
                    onClick={() => form.removeField(field.id)}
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
