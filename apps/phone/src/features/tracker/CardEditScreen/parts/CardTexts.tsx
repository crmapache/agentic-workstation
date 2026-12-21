import { useTranslation } from 'react-i18next'

import {
  CARD_TEXT_MAX,
  CARD_TITLE_MAX,
} from '@agentic-workstation/remote-protocol/planning-edit-commands'
import { TextArea } from '@agentic-workstation/ui/TextArea'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../CardEditScreen.module.scss'
import type { CardForm, CardExact } from '../CardEditScreen.types'

/**
 * Заголовок, подзаголовок и описание. Текст, доехавший урезанным или с метками папок, только
 * читается: сохранённый с телефона, он затёр бы настоящий (ADR 0259).
 */
export const CardTexts = ({
  form,
  exact,
  onChange,
}: {
  form: CardForm
  exact: CardExact
  onChange: (patch: Partial<CardForm>) => void
}) => {
  const { t } = useTranslation()
  const anyInexact = !exact.title || !exact.subtitle || !exact.description

  return (
    <>
      <TextField
        size="touch"
        label={t('cardEdit.title')}
        value={form.title}
        maxLength={CARD_TITLE_MAX}
        disabled={!exact.title}
        onChange={(title) => onChange({ title })}
      />
      <TextField
        size="touch"
        label={t('cardEdit.subtitle')}
        value={form.subtitle}
        maxLength={CARD_TITLE_MAX}
        disabled={!exact.subtitle}
        onChange={(subtitle) => onChange({ subtitle })}
      />
      <TextArea
        label={t('cardEdit.description')}
        placeholder={t('cardEdit.descriptionPlaceholder')}
        value={form.description}
        maxLength={CARD_TEXT_MAX}
        disabled={!exact.description}
        onChange={(description) => onChange({ description })}
      />
      {anyInexact && <p className={styles.note}>{t('cardEdit.notExact')}</p>}
    </>
  )
}
