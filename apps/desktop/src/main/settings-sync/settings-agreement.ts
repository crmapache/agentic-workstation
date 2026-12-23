import { isRecord } from '@shared/records'
import type { SyncGroup } from '@shared/settings-sync'
import { SYNC_GROUPS } from '@shared/settings-sync'

import type { SettingValue, SettingValues } from './setting-source'

/**
 * Что стояло здесь и в аккаунте, когда их сверили в последний раз, - текстами. place - где настройка живёт
 * здесь (папка проекта): соглашение про одну папку о другой ничего не говорит.
 */
export type Agreed = { here: string; account: string; place?: string }

export type StoredSettingsSync = {
  version: 1
  groups: Partial<Record<SyncGroup, boolean>>
  /** Аккаунт, с настройками которого здешние уже сошлись; null - сверка впереди. */
  joined: string | null
  agreed: Record<string, Agreed>
  /** Здешние значения, которые заменил аккаунт при входе: их возвращает одна кнопка. */
  replaced: SettingValues
}

/** Имени нет: элемента не было или его удалили. */
export const NOTHING = '\0'

const inOrder = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(inOrder)
  if (!isRecord(value)) return value

  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((name) => [name, inOrder(value[name])]),
  )
}

/** Значение текстом: порядок полей ничего не значит, иначе одно и то же ездило бы как правка. */
export const keyOf = (value: SettingValue | undefined): string =>
  value === undefined ? NOTHING : JSON.stringify(inOrder(value))

export const storedOf = (raw: unknown): StoredSettingsSync => {
  const value = isRecord(raw) ? raw : {}
  const groups = isRecord(value['groups']) ? value['groups'] : {}

  return {
    version: 1,
    groups: Object.fromEntries(
      SYNC_GROUPS.flatMap((group) =>
        typeof groups[group] === 'boolean' ? [[group, groups[group]]] : [],
      ),
    ),
    joined: typeof value['joined'] === 'string' ? value['joined'] : null,
    agreed: isRecord(value['agreed']) ? (value['agreed'] as Record<string, Agreed>) : {},
    replaced: isRecord(value['replaced']) ? (value['replaced'] as SettingValues) : {},
  }
}
