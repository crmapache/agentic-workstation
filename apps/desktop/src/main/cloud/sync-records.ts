import { isRecord } from '@shared/records'

/**
 * Запись книги облака (ADR 0102, 0168, 0208) - то, что уходит в облако одним шифром: вид и поля, у
 * каждого поля своя отметка часов (edit-clock.ts). Общая для всех книг: трекер и хранилище
 * секретов различаются только видами записей. Слияние - по полю: правка заголовка на одном
 * компьютере и перенос той же записи на другом не затирают друг друга. Удаление - тоже поле
 * (`deleted`): удалённая запись остаётся отметкой, чтобы другой компьютер не вернул её старой копией.
 */

/** Поле: значение и отметка часов правки. */
export type RecordField = [value: unknown, stamp: string]

export type SyncRecord<K extends string = string> = {
  id: string
  kind: K
  fields: Record<string, RecordField>
}

const isField = (value: unknown): value is RecordField =>
  Array.isArray(value) && value.length === 2 && typeof value[1] === 'string'

/** Поля из разобранного JSON: битое поле пропускается, а не ломает запись. */
export const fieldsOf = (value: unknown): Record<string, RecordField> => {
  if (!isRecord(value)) return {}

  const fields: Record<string, RecordField> = {}

  for (const [name, field] of Object.entries(value)) {
    if (isField(field)) fields[name] = [field[0], field[1]]
  }

  return fields
}

/** Текст записи для шифра: вид и поля. */
export const encodeRecord = (record: SyncRecord): string =>
  JSON.stringify({ k: record.kind, f: record.fields })

/**
 * Запись из текста шифра; null - запись не этой книги (её вида нет в isKind) или битая. Все книги
 * лежат в одном аккаунте, и каждая берёт из забора только свои виды.
 */
export const decodeRecord = <K extends string>(
  id: string,
  text: string,
  isKind: (kind: unknown) => kind is K,
): SyncRecord<K> | null => {
  try {
    const parsed = JSON.parse(text) as { k?: unknown; f?: unknown }

    return isKind(parsed.k) ? { id, kind: parsed.k, fields: fieldsOf(parsed.f) } : null
  } catch {
    return null
  }
}

/** Равные отметки бывают только у одной правки; на всякий случай решает текст значения. */
const later = (a: RecordField, b: RecordField): RecordField => {
  if (a[1] !== b[1]) return a[1] > b[1] ? a : b

  return JSON.stringify(a[0]) >= JSON.stringify(b[0]) ? a : b
}

/**
 * Слияние двух копий одной записи: каждое поле - с поздней отметкой. Вид - свой: вид записи не
 * меняется, а копию другого вида книга до слияния не пускает (SyncBook.absorb).
 */
export const mergeRecords = <K extends string>(
  local: SyncRecord<K>,
  remote: SyncRecord<K>,
): SyncRecord<K> => {
  const fields: Record<string, RecordField> = { ...remote.fields }

  for (const [name, field] of Object.entries(local.fields)) {
    const other = fields[name]

    fields[name] = other ? later(field, other) : field
  }

  return { id: local.id, kind: local.kind, fields }
}

/** Одинаковы ли две копии: вид и поля (порядок полей не важен). */
export const sameRecords = (a: SyncRecord, b: SyncRecord): boolean => {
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

/** Все отметки записи: часы учитывают их, чтобы своя следующая правка была позже. */
export const stampsOf = (record: SyncRecord): string[] =>
  Object.values(record.fields).map((field) => field[1])
