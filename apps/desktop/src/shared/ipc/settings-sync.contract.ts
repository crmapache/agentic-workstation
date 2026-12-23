import type { SyncGroup, WindowLook, WindowLookPatch, SettingsSyncState } from '../settings-sync'

/** Часть контракта (contract.ts) про настройки между компьютерами (ADR 0280). */
export type SettingsSyncInvokeContract = {
  'settingsSync:state': { request: void; response: SettingsSyncState }
  'settingsSync:setGroup': { request: { group: SyncGroup; enabled: boolean }; response: void }
  /** Вернуть здешние настройки, которые при входе заменил аккаунт. */
  'settingsSync:restore': { request: void; response: void }
  /** Настройки аккаунта подошли: предложение вернуть свои больше не нужно. */
  'settingsSync:keep': { request: void; response: void }
  /** Больше не предлагать проект с другого компьютера. */
  'settingsSync:forgetProject': { request: { key: string }; response: void }
  /** Окно говорит, какой у него размер текста и кнопки полос: они живут в нём самом. */
  'settingsSync:reportLook': { request: WindowLook; response: void }
}

export type SettingsSyncEventContract = {
  'settingsSync:changed': SettingsSyncState
  /** Поставить вид окна с другого компьютера. */
  'settingsSync:look': WindowLookPatch
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const SETTINGS_SYNC_CHANNELS = {
  'settingsSync:state': true,
  'settingsSync:setGroup': true,
  'settingsSync:restore': true,
  'settingsSync:keep': true,
  'settingsSync:forgetProject': true,
  'settingsSync:reportLook': true,
} satisfies Record<keyof SettingsSyncInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const SETTINGS_SYNC_EVENTS = {
  'settingsSync:changed': true,
  'settingsSync:look': true,
} satisfies Record<keyof SettingsSyncEventContract, true>
