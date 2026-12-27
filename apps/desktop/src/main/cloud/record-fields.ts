import type { SyncRecord } from './sync-records'

/** Чтение полей записи книги облака: чужое или битое значение - пусто, а не ошибка. */

/** Значение поля как есть. */
export const valueOf = (record: SyncRecord, name: string): unknown => record.fields[name]?.[0]

export const textOf = (record: SyncRecord, name: string): string => {
  const value = valueOf(record, name)

  return typeof value === 'string' ? value : ''
}

/** Отметка часов поля; поля нет - раньше всех. */
export const stampOf = (record: SyncRecord, name: string): string => record.fields[name]?.[1] ?? ''

/** id-ссылка (родитель, пространство): пустая строка и не строка - null. */
export const refOf = (record: SyncRecord, name: string): string | null => {
  const value = valueOf(record, name)

  return typeof value === 'string' && value ? value : null
}

export const numberOf = (record: SyncRecord, name: string): number | null => {
  const value = valueOf(record, name)

  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export const flagOf = (record: SyncRecord, name: string): boolean => valueOf(record, name) === true

/** Жива ли запись: удалённая остаётся отметкой и в доску не попадает. */
export const isAlive = <R extends SyncRecord>(record: R | undefined): record is R =>
  record !== undefined && !flagOf(record, 'deleted')
