import type { SecretTarget, SecretEntryView } from '@shared/secrets'

import { HOME_PLACE } from '../workspace/project-places'
import type { SecretEntry } from './secret-records'
import { totpCode, parseTotp } from './totp'

/**
 * Запись для окна: секретные значения - только отметкой, что они есть. folder - живая папка
 * того же места (folderOfEntry), иначе null.
 */
export const viewOf = (
  entry: SecretEntry,
  usedAt: number,
  folder: string | null,
): SecretEntryView => ({
  id: entry.id,
  scope: entry.place === HOME_PLACE ? 'everywhere' : 'project',
  folder,
  kind: entry.kind,
  icon: entry.icon || null,
  title: entry.title,
  urls: entry.urls,
  username: entry.username,
  hasPassword: entry.password !== '',
  hasTotp: entry.totp !== '',
  hasNote: entry.note !== '',
  fields: entry.fields.map(({ id, name, hidden, value }) => ({
    id,
    name,
    hidden,
    value: hidden ? '' : value,
    filled: value !== '',
  })),
  vars: entry.vars.map(({ id, name, value }) => ({ id, name, filled: value !== '' })),
  access: entry.access,
  favorite: entry.favorite,
  createdAt: entry.createdAt,
  updatedAt: entry.updatedAt,
  usedAt,
})

/**
 * Запись для ИИ: что за запись, чем её подставлять и что в ней есть. Значений секретов нет -
 * только имена полей; открытые свои поля, логин и папка видны: по ним он выбирает аккаунт.
 */
export const aiEntryOf = (entry: SecretEntry, folder: string | null = null) => ({
  id: entry.id,
  title: entry.title,
  kind: entry.kind,
  scope: entry.place === HOME_PLACE ? 'everywhere' : 'project',
  ...(folder ? { folder } : {}),
  ...(entry.icon ? { icon: entry.icon } : {}),
  ...(entry.urls.length ? { sites: entry.urls } : {}),
  ...(entry.username ? { username: entry.username } : {}),
  secrets: [
    ...(entry.password ? ['password'] : []),
    ...(entry.totp ? ['totp'] : []),
    ...(entry.note ? ['note'] : []),
    ...entry.fields.filter((field) => field.hidden && field.value).map((field) => field.name),
    ...entry.vars.filter((one) => one.value).map((one) => one.name),
  ],
  ...(entry.fields.some((field) => !field.hidden)
    ? {
        fields: Object.fromEntries(
          entry.fields.filter((field) => !field.hidden).map((field) => [field.name, field.value]),
        ),
      }
    : {}),
  ...(entry.access === 'ask' ? { asks: 'the person confirms every use' } : {}),
})

/** Поле записи по ссылке ИИ: значение, подпись для журнала и карточки, секрет ли оно. */
export type PickedField = { value: string; label: string; secret: boolean }

const TOTP_NAMES = ['totp', '2fa', 'otp', 'code', 'one-time code']

/** Имена, по которым ИИ может назвать поле записи: для ответа «такого поля нет». */
export const fieldNamesOf = (entry: SecretEntry): string[] => [
  ...(entry.username ? ['username'] : []),
  ...(entry.password ? ['password'] : []),
  ...(entry.totp ? ['totp'] : []),
  ...(entry.note ? ['note'] : []),
  ...entry.fields.map((field) => field.name),
  ...entry.vars.map((one) => one.name),
]

/**
 * Поле записи по имени из ссылки ИИ: password, username, totp (код сейчас), note, имя своего
 * поля или переменной. Пустое или нет такого - null.
 */
export const pickField = (entry: SecretEntry, field: string, now: number): PickedField | null => {
  const name = field.trim()
  const lower = name.toLowerCase()

  if (lower === 'password' && entry.password)
    return { value: entry.password, label: 'password', secret: true }
  if (lower === 'username' && entry.username)
    return { value: entry.username, label: 'username', secret: false }
  if (lower === 'note' && entry.note) return { value: entry.note, label: 'note', secret: true }

  if (TOTP_NAMES.includes(lower) && entry.totp) {
    const key = parseTotp(entry.totp)

    return key ? { value: totpCode(key, now).code, label: '2FA code', secret: true } : null
  }

  const custom =
    entry.fields.find((one) => one.name === name) ??
    entry.fields.find((one) => one.name.toLowerCase() === lower)

  if (custom?.value) return { value: custom.value, label: custom.name, secret: custom.hidden }

  const variable =
    entry.vars.find((one) => one.name === name) ??
    entry.vars.find((one) => one.name.toLowerCase() === lower)

  return variable?.value ? { value: variable.value, label: variable.name, secret: true } : null
}

/** Значение для «глаза» и копирования в окне; код 2FA - на сейчас и до какого момента верен. */
export const targetValue = (
  entry: SecretEntry,
  target: SecretTarget,
  now: number,
): { value: string; validUntil: number | null } | null => {
  if (target === 'password')
    return entry.password ? { value: entry.password, validUntil: null } : null
  if (target === 'note') return entry.note ? { value: entry.note, validUntil: null } : null

  if (target === 'totp') {
    const key = entry.totp ? parseTotp(entry.totp) : null

    if (!key) return null

    const { code, validUntil } = totpCode(key, now)

    return { value: code, validUntil }
  }

  const [kind, id] = target.split(':')
  const value =
    kind === 'field'
      ? entry.fields.find((one) => one.id === id)?.value
      : kind === 'var'
        ? entry.vars.find((one) => one.id === id)?.value
        : undefined

  return value ? { value, validUntil: null } : null
}

/** Все секретные значения записи - для маски ответов инструментов (secret-scrub.ts). */
export const secretValuesOf = (entry: SecretEntry): string[] => [
  entry.password,
  entry.totp,
  entry.note,
  ...entry.fields.filter((field) => field.hidden).map((field) => field.value),
  ...entry.vars.map((one) => one.value),
]
