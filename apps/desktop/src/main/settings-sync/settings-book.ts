import type { RecordBook } from '../cloud/record-book'
import { textOf } from '../cloud/record-fields'
import type { SyncRecord } from '../cloud/sync-records'
import type { SettingValue } from './setting-source'

/**
 * Настройки в книге облака (ADR 0280): запись на имя. id записи случайный, как у всех книг, чтобы по нему
 * нельзя было узнать имя настройки. Поэтому два компьютера, впервые сохранившие одно и то же, заводят по
 * записи - и оба читают ту, чью правку сделали позже.
 */
export const SETTING_KINDS = ['setting'] as const
export type SettingKind = (typeof SETTING_KINDS)[number]
export type SettingsBook = RecordBook<SettingKind>

/** Значение в аккаунте: value undefined - элемент удалили. */
export type AccountValue = { id: string; value: SettingValue | undefined }

const stampOf = (record: SyncRecord): string => record.fields['value']?.[1] ?? ''

/** Значение лежит обёрткой `{v}`: сам null - настоящее значение («как в прошлой вкладке»), а не удаление. */
const valueIn = (record: SyncRecord): SettingValue | undefined => {
  const raw = record.fields['value']?.[0]

  return typeof raw === 'object' && raw !== null && 'v' in raw
    ? ((raw as { v: SettingValue }).v ?? null)
    : undefined
}

/** Что в аккаунте под каждым именем. */
export const accountValues = (book: SettingsBook): Map<string, AccountValue> => {
  const latest = new Map<string, SyncRecord>()

  for (const record of book.records('setting')) {
    const name = textOf(record, 'name')
    const known = latest.get(name)

    if (name && (!known || stampOf(record) > stampOf(known))) latest.set(name, record)
  }

  return new Map(
    [...latest].map(([name, record]) => [name, { id: record.id, value: valueIn(record) }]),
  )
}

/** Записать имя: undefined - удалить элемент. Тихо: пачку заканчивает book.commit(). */
export const writeAccountValue = (
  book: SettingsBook,
  name: string,
  known: AccountValue | undefined,
  value: SettingValue | undefined,
) => {
  const wrapped = value === undefined ? null : { v: value }

  if (known) book.write(known.id, { value: wrapped }, true)
  else book.create('setting', { name, value: wrapped }, { silent: true })
}
