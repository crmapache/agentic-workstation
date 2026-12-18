import type { SyncRecord } from '../cloud/sync-records'

/**
 * Запись трекера - запись книги облака (cloud/sync-records.ts) с видами доски: пространство,
 * проект, поток, группа, карточка, комментарий карточки и файл комментария (ADR 0236). Слияние,
 * отметки и шифр - общие с хранилищем секретов. Прежняя версия IDE комментариев и файлов не знает
 * и пропускает их при заборе, как чужой вид.
 */

export type RecordKind = 'space' | 'project' | 'flow' | 'group' | 'card' | 'comment' | 'file'

export const RECORD_KINDS: readonly RecordKind[] = [
  'space',
  'project',
  'flow',
  'group',
  'card',
  'comment',
  'file',
]

export type TrackerRecord = SyncRecord<RecordKind>

/** Вид записи трекера: остальные виды аккаунта (хранилище) книга трекера пропускает. */
export const isTrackerKind = (value: unknown): value is RecordKind =>
  typeof value === 'string' && (RECORD_KINDS as readonly string[]).includes(value)

/** Значение поля как есть. */
export const valueOf = (record: TrackerRecord, name: string): unknown => record.fields[name]?.[0]

export const textOf = (record: TrackerRecord, name: string): string => {
  const value = valueOf(record, name)

  return typeof value === 'string' ? value : ''
}

/** id-ссылка (родитель, пространство): пустая строка и не строка - null. */
export const refOf = (record: TrackerRecord, name: string): string | null => {
  const value = valueOf(record, name)

  return typeof value === 'string' && value ? value : null
}

export const numberOf = (record: TrackerRecord, name: string): number | null => {
  const value = valueOf(record, name)

  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export const flagOf = (record: TrackerRecord, name: string): boolean =>
  valueOf(record, name) === true

/** Жива ли запись: удалённая остаётся отметкой и в доску не попадает. */
export const isAlive = (record: TrackerRecord | undefined): record is TrackerRecord =>
  record !== undefined && !flagOf(record, 'deleted')
