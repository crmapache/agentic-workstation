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

export { flagOf, isAlive, numberOf, refOf, textOf, valueOf } from '../cloud/record-fields'
