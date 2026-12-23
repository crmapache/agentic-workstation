import type { ActivityBarId } from './window'

/**
 * Настройки, которые ездят между компьютерами аккаунта (ADR 0280): группами, каждая - своим
 * выключателем на этом компьютере. Владелец - главный процесс (main/settings-sync).
 */
export const SYNC_GROUPS = ['look', 'sound', 'models', 'projects', 'calendar'] as const
export type SyncGroup = (typeof SYNC_GROUPS)[number]

export const isSyncGroup = (value: unknown): value is SyncGroup =>
  SYNC_GROUPS.some((group) => group === value)

/** Проект с другого компьютера аккаунта, которого здесь нет: его можно клонировать. */
export type ElsewhereProject = {
  /** Адрес репозитория без способа доступа: один и тот же на всех компьютерах. */
  key: string
  name: string
  url: string
}

export type SettingsSyncState = {
  /** Аккаунт есть и первая сверка прошла: настройки и правда ездят. */
  isActive: boolean
  groups: Record<SyncGroup, boolean>
  /** Сколько здешних настроек заменили настройки аккаунта при входе; их можно вернуть. */
  replaced: number
  elsewhere: ElsewhereProject[]
}

export const OFF_SETTINGS_SYNC: SettingsSyncState = {
  isActive: false,
  groups: { look: true, sound: true, models: true, projects: true, calendar: true },
  replaced: 0,
  elsewhere: [],
}

/**
 * Вид окна живёт в самом окне (localStorage, ADR 0024, 0112), а не в главном процессе: окно
 * говорит, что стоит сейчас, и ставит пришедшее.
 */
export type WindowLook = {
  textSize: number
  /** Порядок и спрятанные кнопки полосы; null - как задумано в IDE. */
  bars: Record<ActivityBarId, object | null>
}

export type WindowLookPatch = { textSize?: number; bars?: Partial<WindowLook['bars']> }
