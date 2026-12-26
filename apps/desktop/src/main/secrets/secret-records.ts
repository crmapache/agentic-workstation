import { isRecord } from '@shared/records'
import type { SecretKind, SecretAccess } from '@shared/secrets'
import { SECRET_KINDS, SECRET_ACCESS, DEFAULT_SECRET_ACCESS } from '@shared/secrets'

import type { SyncRecord } from '../cloud/sync-records'

/**
 * Запись хранилища (ADR 0168) - запись книги облака (cloud/sync-records.ts) рядом с записями
 * трекера под одним шифром ключа аккаунта: вид `secret` (или папка) и поля с отметками часов.
 * Слияние - по полю, общее с трекером: пароль, сменённый на одном компьютере, и заголовок,
 * поправленный на другом, не затирают друг друга. Каждая книга берёт из забора только свои виды.
 */

export const SECRET_RECORD_KIND = 'secret'

/**
 * Папка записей - свой вид записи облака, а не запись `secret` с особым полем: IDE до папок вид
 * `secret-folder` пропускает, а запись `secret` без своего вида читала бы пустым входом на сайт.
 */
export const FOLDER_RECORD_KIND = 'secret-folder'

export type SecretRecordKind = typeof SECRET_RECORD_KIND | typeof FOLDER_RECORD_KIND

export type SecretRecord = SyncRecord<SecretRecordKind>

/** Своё поле записи как оно хранится: значение - всегда, скрытое оно или нет - отметкой. */
export type StoredSecretField = { id: string; name: string; hidden: boolean; value: string }

export type StoredSecretVar = { id: string; name: string; value: string }

/** Запись, разобранная из полей: с секретными значениями, только для главного процесса. */
export type SecretEntry = {
  id: string
  /** Чья запись: ключ места проекта (workspace/project-places.ts), `home` - общая на все проекты. */
  place: string
  /** Папка того же места (id); пусто - без папки. Удалённая папка тоже значит «без папки». */
  folder: string
  kind: SecretKind
  /** Выбранный значок; пусто - подбирается сам (shared/secret-icons.ts). */
  icon: string
  title: string
  urls: string[]
  username: string
  password: string
  totp: string
  note: string
  fields: StoredSecretField[]
  vars: StoredSecretVar[]
  access: SecretAccess
  /** Место в своей группе, поставленное рукой (cloud/sync-rank.ts); пусто - стоит по алфавиту. */
  rank: string
  /** Отмечена звездой. */
  favorite: boolean
  createdAt: number
  /** Последняя правка самой записи: перенос плитки и звезда - не правка. */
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

/** Виды записей хранилища: остальные виды аккаунта (трекер) книга хранилища пропускает. */
export const SECRET_RECORD_KINDS: readonly SecretRecordKind[] = [
  SECRET_RECORD_KIND,
  FOLDER_RECORD_KIND,
]

/** Время правки из отметки часов (мс в base36 до первой точки). */
const stampTime = (stamp: string): number => {
  const ms = parseInt(stamp.split('.')[0] ?? '', 36)

  return Number.isFinite(ms) ? ms : 0
}

/** Поля о том, как запись стоит на странице, а не что в ней лежит. */
const PLACING_FIELDS: readonly string[] = ['rank', 'favorite']

/** Когда запись правили в последний раз; 0 - полей нет. */
const editedAt = (record: SecretRecord): number =>
  Math.max(
    0,
    ...Object.entries(record.fields)
      .filter(([name]) => !PLACING_FIELDS.includes(name))
      .map(([, [, stamp]]) => stampTime(stamp)),
  )

const value = (record: SecretRecord, name: string): unknown => record.fields[name]?.[0]

const text = (record: SecretRecord, name: string): string => {
  const raw = value(record, name)

  return typeof raw === 'string' ? raw : ''
}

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
    icon: text(record, 'icon'),
    title: text(record, 'title'),
    urls: Array.isArray(urls) ? urls.filter((url): url is string => typeof url === 'string') : [],
    username: text(record, 'username'),
    password: text(record, 'password'),
    totp: text(record, 'totp'),
    note: text(record, 'note'),
    fields: fieldsList(value(record, 'fields')),
    vars: varsList(value(record, 'vars')),
    access: SECRET_ACCESS.find((one) => one === access) ?? DEFAULT_SECRET_ACCESS,
    rank: text(record, 'rank'),
    favorite: value(record, 'favorite') === true,
    createdAt: typeof created === 'number' ? created : 0,
    updatedAt: editedAt(record),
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
