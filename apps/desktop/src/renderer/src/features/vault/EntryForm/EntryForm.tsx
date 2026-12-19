import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { SECRET_KINDS, SECRET_LIMITS } from '@shared/secrets'

import { ChoiceField } from '@agentic-workstation/ui/ChoiceField'
import { TextField } from '@agentic-workstation/ui/TextField'

import { CODE_FIELDS } from './EntryForm.constants'
import styles from './EntryForm.module.scss'
import type { EntryFormProps } from './EntryForm.types'
import { AccessFields } from './parts/AccessFields'
import { CustomFields } from './parts/CustomFields'
import { EnvVars } from './parts/EnvVars'
import { IconPicker } from './parts/IconPicker'
import { LoginFields } from './parts/LoginFields'
import { NoteInput } from './parts/NoteInput'
import { SitesField } from './parts/SitesField'

/**
 * Форма записи в окне: вид (только у новой), значок, имя, поля своего вида, заметка, свои поля, доступ
 * ИИ, где видна и папка. Поля стоят рядами по два-три, чтобы форма входа влезала в окно без прокрутки:
 * вид и имя, логин с паролем и 2FA, сайты рядом с заметкой. Секреты сохранённой записи окно не
 * знает - их поля пустые с «Unchanged». Состояние и отправка - у useEntryForm в окне записи:
 * подвалу нужна та же форма.
 */
export const EntryForm = ({ form, isHome, folders }: EntryFormProps) => {
  const { t } = useTranslation()
  const { state, parts, error } = form
  const isNew = state.id === null
  const titleError = error && CODE_FIELDS[error] === 'title' ? t(`vault.codes.${error}`) : undefined

  const handleKind = (value: string) => {
    const kind = SECRET_KINDS.find((one) => one === value)

    if (kind) form.patch({ kind })
  }

  return (
    <div className={styles.form}>
      <div className={clsx(styles.head, isNew && styles.withKind)}>
        {isNew && (
          <ChoiceField
            label={t('vault.form.kind')}
            value={state.kind}
            options={SECRET_KINDS.map((kind) => ({
              value: kind,
              label: t(`vault.kinds.${kind}`),
              description: t(`vault.kindHints.${kind}`),
            }))}
            onPick={handleKind}
          />
        )}
        <IconPicker form={form} />
        <TextField
          data-autofocus
          label={t('vault.form.title')}
          placeholder={t(`vault.form.titlePlaceholder.${state.kind}`)}
          value={state.title}
          maxLength={SECRET_LIMITS.title}
          error={titleError}
          onChange={(title) => form.patch({ title })}
        />
      </div>
      {parts.login && <LoginFields form={form} />}
      {parts.vars && <EnvVars form={form} />}
      <div className={styles.row}>
        {parts.login && <SitesField form={form} />}
        <NoteInput
          state={state.note}
          filled={state.saved.note}
          onLoad={() => form.load('note')}
          onChange={(value) => form.setSecret('note', value)}
        />
      </div>
      {parts.fields && <CustomFields form={form} />}
      <AccessFields form={form} isHome={isHome} folders={folders} />
    </div>
  )
}
