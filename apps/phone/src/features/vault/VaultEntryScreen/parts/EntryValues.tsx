import { useTranslation } from 'react-i18next'

import type { VaultEntryWire } from '@agentic-workstation/remote-protocol/vault-wire-types'
import { Section } from '@agentic-workstation/ui/Section'
import { TextArea } from '@agentic-workstation/ui/TextArea'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../VaultEntryScreen.module.scss'
import type { VaultForm } from '../VaultEntryScreen.types'
import { hasSignIn, hasNotePart } from '../../vault.utils'
import { SecretInput } from './SecretInput'

/**
 * Значения записи под вводом: вход (логин, пароль, ключ 2FA), свои поля, переменные ключей и
 * заметка. Секрет только вписывается: что в нём сейчас, телефон не видит, видит лишь «заполнено».
 */
export const EntryValues = ({
  entry,
  form,
  update,
}: {
  entry: VaultEntryWire
  form: VaultForm
  update: (patch: Partial<VaultForm>) => void
}) => {
  const { t } = useTranslation()
  const setField = (id: string, value: string) =>
    update({ fields: { ...form.fields, [id]: value } })
  const setVar = (id: string, value: string) => update({ vars: { ...form.vars, [id]: value } })

  return (
    <>
      {hasSignIn(entry) && (
        <Section size="sm" title={t('vault.signIn')}>
          <div className={styles.group}>
            <TextField
              size="touch"
              label={t('vault.username')}
              value={form.username}
              autoComplete="off"
              autoCapitalize="off"
              onChange={(username) => update({ username })}
            />
            <SecretInput
              label={t('vault.password')}
              filled={entry.hasPassword}
              value={form.password}
              onChange={(password) => update({ password })}
            />
            <SecretInput
              label={t('vault.totp')}
              filled={entry.hasTotp}
              value={form.totp}
              onChange={(totp) => update({ totp })}
            />
          </div>
        </Section>
      )}
      {entry.vars.length > 0 && (
        <Section size="sm" title={t('vault.variables')}>
          <div className={styles.group}>
            {entry.vars.map((one) => (
              <SecretInput
                key={one.id}
                label={one.name}
                filled={one.filled}
                value={form.vars[one.id] ?? ''}
                onChange={(value) => setVar(one.id, value)}
              />
            ))}
          </div>
        </Section>
      )}
      {entry.fields.length > 0 && (
        <Section size="sm" title={t('vault.fields')}>
          <div className={styles.group}>
            {entry.fields.map((field) =>
              field.hidden ? (
                <SecretInput
                  key={field.id}
                  label={field.name}
                  filled={field.filled}
                  value={form.fields[field.id] ?? ''}
                  onChange={(value) => setField(field.id, value)}
                />
              ) : (
                <TextField
                  key={field.id}
                  size="touch"
                  label={field.name}
                  value={form.fields[field.id] ?? ''}
                  onChange={(value) => setField(field.id, value)}
                />
              ),
            )}
          </div>
        </Section>
      )}
      {hasNotePart(entry) && (
        <Section size="sm" title={t('vault.note')}>
          <TextArea
            label={t('vault.note')}
            placeholder={entry.hasNote ? t('vault.noteReplaces') : t('vault.emptyHint2')}
            value={form.note}
            onChange={(note) => update({ note })}
          />
        </Section>
      )}
    </>
  )
}
