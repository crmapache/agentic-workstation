import type { TrackerRecord } from './tracker-records'
import { flagOf, textOf, numberOf } from './tracker-records'

/** Что запись файла комментария говорит о самом файле (ADR 0236). */
export const sizeOf = (record: TrackerRecord): number => numberOf(record, 'size') ?? 0

/** Аккаунт облака, где файл лежит целиком; '' - ещё нигде (или запись прежней версии). */
export const uploadedTo = (record: TrackerRecord): string => textOf(record, 'uploadedTo')

/** Файл удалили навсегда ради места (ADR 0277): запись остаётся строкой лога, байтов нет нигде. */
export const isErased = (record: TrackerRecord): boolean => numberOf(record, 'erasedAt') !== null

/** Когда запись удалили: время из отметки часов поля deleted (ADR 0102, edit-clock.ts). */
export const deletedAt = (record: TrackerRecord): number | null => {
  const stamp = record.fields.deleted?.[1]

  if (!flagOf(record, 'deleted') || !stamp) return null

  const ms = parseInt(stamp.split('.')[0] ?? '', 36)

  return Number.isFinite(ms) ? ms : null
}
