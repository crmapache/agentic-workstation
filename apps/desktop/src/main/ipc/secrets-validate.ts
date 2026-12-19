import type { SecretDraft, SecretTarget, SecretFolderDraft } from '@shared/secrets'
import { SECRET_KINDS, SECRET_ACCESS } from '@shared/secrets'

import { assertOneOf, assertString } from './validate'

const SCOPES = ['project', 'everywhere'] as const

const recordOf = (value: unknown, name: string): Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error(`Ожидался объект в поле ${name}`)

  return value as Record<string, unknown>
}

const listOf = (value: unknown, name: string): unknown[] => {
  if (!Array.isArray(value)) throw new Error(`Ожидался список в поле ${name}`)

  return value
}

const stringOf = (value: unknown, name: string): string => {
  assertString(value, name)

  return value
}

/** Секрет: undefined - оставить, строка - заменить. Другое - ошибка окна. */
const optionalString = (value: unknown, name: string): string | undefined =>
  value === undefined ? undefined : stringOf(value, name)

/** Запись из формы окна: форма проверяется здесь, смысл (длины, адреса) - в secret-drafts.ts. */
export const parseSecretDraft = (value: unknown): SecretDraft => {
  const draft = recordOf(value, 'draft')
  const id = draft['id'] === null ? null : stringOf(draft['id'], 'id')

  return {
    id,
    scope: assertOneOf(draft['scope'], SCOPES, 'scope'),
    folder: draft['folder'] === null ? null : stringOf(draft['folder'], 'folder'),
    kind: assertOneOf(draft['kind'], SECRET_KINDS, 'kind'),
    icon: draft['icon'] === null ? null : stringOf(draft['icon'], 'icon'),
    title: stringOf(draft['title'], 'title'),
    urls: listOf(draft['urls'], 'urls').map((url) => stringOf(url, 'urls')),
    username: stringOf(draft['username'], 'username'),
    password: optionalString(draft['password'], 'password'),
    totp: optionalString(draft['totp'], 'totp'),
    note: optionalString(draft['note'], 'note'),
    fields: listOf(draft['fields'], 'fields').map((raw) => {
      const field = recordOf(raw, 'fields')

      return {
        id: stringOf(field['id'], 'fields.id'),
        name: stringOf(field['name'], 'fields.name'),
        hidden: field['hidden'] === true,
        value: optionalString(field['value'], 'fields.value'),
      }
    }),
    vars: listOf(draft['vars'], 'vars').map((raw) => {
      const one = recordOf(raw, 'vars')

      return {
        id: stringOf(one['id'], 'vars.id'),
        name: stringOf(one['name'], 'vars.name'),
        value: optionalString(one['value'], 'vars.value'),
      }
    }),
    access: assertOneOf(draft['access'], SECRET_ACCESS, 'access'),
  }
}

/** Папка из окна: новая (id null) или новое имя; смысл имени - в secret-folders.ts. */
export const parseFolderDraft = (value: unknown): SecretFolderDraft => {
  const folder = recordOf(value, 'folder')

  return {
    id: folder['id'] === null ? null : stringOf(folder['id'], 'id'),
    scope: assertOneOf(folder['scope'], SCOPES, 'scope'),
    name: stringOf(folder['name'], 'name'),
  }
}

const TARGET = /^(password|totp|note|(field|var):[\w-]{1,100})$/

/** Что открыть или скопировать: пароль, код, заметка, своё поле или переменная по id. */
export const parseSecretTarget = (value: unknown): SecretTarget => {
  assertString(value, 'target')

  if (!TARGET.test(value)) throw new Error('Недопустимое значение в поле target')

  return value as SecretTarget
}
