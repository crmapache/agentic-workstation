import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Section } from '@agentic-workstation/ui/Section'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../CardEditScreen.module.scss'
import type { CardForm } from '../CardEditScreen.types'

/**
 * Срок: дата и, если нужно, время - местные там, где смотрят, как у доски. Поля - системные
 * выбора даты и часа телефона: под палец они удобнее своих.
 */
export const DueFields = ({
  form,
  disabled,
  onChange,
}: {
  form: CardForm
  disabled: boolean
  onChange: (patch: Partial<CardForm>) => void
}) => {
  const { t } = useTranslation()

  return (
    <Section size="sm" title={t('cardEdit.due')}>
      <div className={styles.row}>
        <TextField
          size="touch"
          type="date"
          label={t('cardEdit.date')}
          value={form.date}
          disabled={disabled}
          onChange={(date) => onChange(date ? { date } : { date: '', time: '' })}
        />
        <TextField
          size="touch"
          type="time"
          label={t('cardEdit.time')}
          value={form.time}
          disabled={disabled || !form.date}
          onChange={(time) => onChange({ time })}
        />
      </div>
      {form.date && !disabled && (
        <div className={styles.clear}>
          {form.time && (
            <Button size="touch" variant="ghost" onClick={() => onChange({ time: '' })}>
              {t('cardEdit.noTime')}
            </Button>
          )}
          <Button size="touch" variant="ghost" onClick={() => onChange({ date: '', time: '' })}>
            {t('cardEdit.clearDue')}
          </Button>
        </div>
      )}
    </Section>
  )
}
