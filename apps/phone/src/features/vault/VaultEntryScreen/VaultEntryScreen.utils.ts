import type { CommandArgs } from '@agentic-workstation/remote-protocol/commands'
import type { VaultEntryWire } from '@agentic-workstation/remote-protocol/vault-wire-types'

import type { VaultForm } from './VaultEntryScreen.types'

/** Форма записи: логин и открытые поля - как есть, секреты - пустыми: их телефон не знает. */
export const formOf = (entry: VaultEntryWire): VaultForm => ({
  username: entry.username,
  password: '',
  totp: '',
  note: '',
  fields: Object.fromEntries(
    entry.fields.filter((field) => !field.hidden).map((field) => [field.id, field.value]),
  ),
  vars: {},
})

const changed = (pairs: Record<string, string>, before: (id: string) => string) =>
  Object.entries(pairs)
    .filter(([id, value]) => value !== '' && value !== before(id))
    .map(([id, value]) => ({ id, value }))

/**
 * Что отправить: только набранное. Пустое не уходит - стереть секрет с телефона нельзя; логин и
 * открытое поле - если стали другими. null - отправлять нечего, кнопка погашена.
 */
export const fillArgs = (
  projectKey: string,
  entry: VaultEntryWire,
  form: VaultForm,
): CommandArgs<'vault.fill'> | null => {
  const openValue = (id: string) => entry.fields.find((field) => field.id === id)?.value ?? ''
  const fields = changed(form.fields, openValue)
  const vars = changed(form.vars, () => '')
  const username = form.username.trim()
  const args: CommandArgs<'vault.fill'> = {
    projectKey,
    entryId: entry.id,
    ...(username && username !== entry.username && { username }),
    ...(form.password && { password: form.password }),
    ...(form.totp.trim() && { totp: form.totp.trim() }),
    ...(form.note.trim() && { note: form.note }),
    fields,
    vars,
  }
  const named =
    'username' in args ||
    'password' in args ||
    'totp' in args ||
    'note' in args ||
    fields.length > 0 ||
    vars.length > 0

  return named ? args : null
}
