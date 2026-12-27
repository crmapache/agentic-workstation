import { isRecord } from '@shared/records'
import { dayNumber } from '@shared/tracker-repeat'

import { valueOf } from '../cloud/record-fields'
import type { SyncRecord } from '../cloud/sync-records'

/**
 * Запись трекера - запись книги облака (cloud/sync-records.ts) с видами доски: пространство,
 * лист (project), колонка канбана (group), карточка, её подзадача (ADR 0296), комментарий и файл
 * комментария (ADR 0236); flow - поток прежних версий IDE, его переводит в лист healLists (ADR 0289). Слияние,
 * отметки и шифр - общие с хранилищем секретов. Прежняя версия IDE комментариев и файлов не знает
 * и пропускает их при заборе, как чужой вид.
 */

export type RecordKind =
  'space' | 'project' | 'flow' | 'group' | 'card' | 'subtask' | 'comment' | 'file'

export const RECORD_KINDS: readonly RecordKind[] = [
  'space',
  'project',
  'flow',
  'group',
  'card',
  'subtask',
  'comment',
  'file',
]

export type TrackerRecord = SyncRecord<RecordKind>

/** Вид записи трекера: остальные виды аккаунта (хранилище) книга трекера пропускает. */
export const isTrackerKind = (value: unknown): value is RecordKind =>
  typeof value === 'string' && (RECORD_KINDS as readonly string[]).includes(value)

/**
 * День срока карточки; null - срока нет или он не дата. Место на недельном листе - не он, а день
 * карточки: его знают и подзадачи (TrackerTree.dateOf, ADR 0296).
 */
export const dueDateOf = (record: TrackerRecord): string | null => {
  const due = valueOf(record, 'due')
  const date = isRecord(due) ? due.date : null

  return typeof date === 'string' && dayNumber(date) !== null ? date : null
}

export { flagOf, isAlive, numberOf, refOf, stampOf, textOf, valueOf } from '../cloud/record-fields'
