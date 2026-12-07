import type { SecretKind, SecretAccess } from '@shared/secrets'
import { SECRET_KINDS, SECRET_ACCESS, DEFAULT_SECRET_ACCESS } from '@shared/secrets'

import type { RecordField } from '../tracker/tracker-records'
import { fieldsOf } from '../tracker/tracker-records'

/**
 * Запись хранилища (ADR 0168) - то, что уходит в облако одним шифром ключа аккаунта рядом с
 * записями трекера: вид `secret` и поля, у каждого поля своя отметка часов (tracker-clock.ts).
 * Слияние - по полю, как у трекера: пароль, сменённый на одном компьютере, и заголовок,
 * поправленный на другом, не затирают друг друга. Трекер записи чужого вида пропускает
 * (decodeRecord), это хранилище - записи трекера.
 */

export const SECRET_RECORD_KIND = 'secret'

/**
 * Папка записей - свой вид записи облака, а не запись `secret` с особым полем: IDE до папок вид
 * `secret-folder` пропускает, а запись `secret` без своего вида читала бы пустым входом на сайт.
 */
export const FOLDER_RECORD_KIND = 'secret-folder'

export type SecretRecordKind = typeof SECRET_RECORD_KIND | typeof FOLDER_RECORD_KIND

export type SecretRecord = {
  id: string
  kind: SecretRecordKind
  fields: Record<string, RecordField>
}

/** Своё поле записи как оно хранится: значение - всегда, скрытое оно или нет - отметкой. */
export type StoredSecretField = { id: string; name: string; hidden: boolean; value: string }

export type StoredSecretVar = { id: string; name: string; value: string }

/** Запись, разобранная из полей: с секретными значениями, только для главного процесса. */
export type SecretEntry = {
  id: string
  /** Чья запись: ключ места проекта (secret-places.ts), `home` - общая на все проекты. */
  place: string
  /** Папка того же места (id); пусто - без папки. Удалённая папка тоже значит «без папки». */
  folder: string
  kind: SecretKind
  title: string
  urls: string[]
  username: string
  password: string
  totp: string
  note: string
  fields: StoredSecretField[]
  vars: StoredSecretVar[]
  access: SecretAccess
  createdAt: number
  updatedAt: number
  deleted: boolean
}

/** Папка записей, разобранная из полей. */
export type SecretFolder = {
  id: string
  /** Место папки, как у записи: записи других мест в неё не встают. */
  place: string
  name: string
  createdAt: number
  deleted: boolean
}

const isRecordKind = (kind: unknown): kind is SecretRecordKind =>
  kind === SECRET_RECORD_KIND || kind === FOLDER_RECORD_KIND

/** Текст записи для шифра облака: вид и поля, как у трекера. */
export const encodeSecret = (record: SecretRecord): string =>
  JSON.stringify({ k: record.kind, f: record.fields })

/** Запись из текста шифра; null - запись не хранилища (трекер, битая). */
export const decodeSecret = (id: string, text: string): SecretRecord | null => {
  try {
    const parsed = JSON.parse(text) as { k?: unknown; f?: unknown }

    return isRecordKind(parsed.k) ? { id, kind: parsed.k, fields: fieldsOf(parsed.f) } : null
  } catch {
    return null
  }
}

/** Поздняя из двух правок поля; равные отметки бывают только у одной правки. */
const later = (a: RecordField, b: RecordField): RecordField => {
  if (a[1] !== b[1]) return a[1] > b[1] ? a : b

  return JSON.stringify(a[0]) >= JSON.stringify(b[0]) ? a : b
}

/** Слияние двух копий одной записи: каждое поле - с поздней отметкой. */
export const mergeSecrets = (local: SecretRecord, remote: SecretRecord): SecretRecord => {
  const fields: Record<string, RecordField> = { ...remote.fields }

  for (const [name, field] of Object.entries(local.fields)) {
    const other = fields[name]

    fields[name] = other ? later(field, other) : field
  }

  return { id: local.id, kind: local.kind, fields }
}

/** Одинаковы ли поля двух копий (порядок полей не важен). */
export const sameSecrets = (a: SecretRecord, b: SecretRecord): boolean => {
  const names = Object.keys(a.fields)

  if (a.kind !== b.kind || names.length !== Object.keys(b.fields).length) return false

  return names.every((name) => {
    const left = a.fields[name]
    const right = b.fields[name]

    return (
      right !== undefined &&
      left?.[1] === right[1] &&
      JSON.stringify(left[0]) === JSON.stringify(right[0])
    )
  })
}

export const stampsOfSecret = (record: SecretRecord): string[] =>
  Object.values(record.fields).map((field) => field[1])

/** Время правки из отметки часов (мс в base36 до первой точки). */
const stampTime = (stamp: string): number => {
  const ms = parseInt(stamp.split('.')[0] ?? '', 36)

  return Number.isFinite(ms) ? ms : 0
}

const value = (record: SecretRecord, name: string): unknown => record.fields[name]?.[0]

const text = (record: SecretRecord, name: string): string => {
  const raw = value(record, name)

  return typeof raw === 'string' ? raw : ''
}

const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw)

const fieldsList = (raw: unknown): StoredSecretField[] =>
  Array.isArray(raw)
    ? raw.flatMap((item) =>
        isRecord(item) && typeof item['id'] === 'string' && typeof item['name'] === 'string'
          ? [
              {
                id: item['id'],
                name: item['name'],
                hidden: item['hidden'] !== false,
                value: typeof item['value'] === 'string' ? item['value'] : '',
              },
            ]
          : [],
      )
    : []

const varsList = (raw: unknown): StoredSecretVar[] =>
  Array.isArray(raw)
    ? raw.flatMap((item) =>
        isRecord(item) && typeof item['id'] === 'string' && typeof item['name'] === 'string'
          ? [
              {
                id: item['id'],
                name: item['name'],
                value: typeof item['value'] === 'string' ? item['value'] : '',
              },
            ]
          : [],
      )
    : []

/** Запись полями - в разобранную. Чужой вид, доступ, кривые списки - по умолчанию, а не отказ. */
export const entryOf = (record: SecretRecord): SecretEntry => {
  const kind = value(record, 'type')
  const access = value(record, 'access')
  const urls = value(record, 'urls')
  const created = value(record, 'createdAt')

  return {
    id: record.id,
    place: text(record, 'place'),
    folder: text(record, 'folder'),
    kind: SECRET_KINDS.find((one) => one === kind) ?? 'login',
    title: text(record, 'title'),
    urls: Array.isArray(urls) ? urls.filter((url): url is string => typeof url === 'string') : [],
    username: text(record, 'username'),
    password: text(record, 'password'),
    totp: text(record, 'totp'),
    note: text(record, 'note'),
    fields: fieldsList(value(record, 'fields')),
    vars: varsList(value(record, 'vars')),
    access: SECRET_ACCESS.find((one) => one === access) ?? DEFAULT_SECRET_ACCESS,
    createdAt: typeof created === 'number' ? created : 0,
    updatedAt: Math.max(0, ...stampsOfSecret(record).map(stampTime)),
    deleted: value(record, 'deleted') === true,
  }
}

/** Папка полями - в разобранную. */
export const folderOf = (record: SecretRecord): SecretFolder => {
  const created = value(record, 'createdAt')

  return {
    id: record.id,
    place: text(record, 'place'),
    name: text(record, 'name'),
    createdAt: typeof created === 'number' ? created : 0,
    deleted: value(record, 'deleted') === true,
  }
}
