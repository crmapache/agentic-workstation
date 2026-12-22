import type { VoiceLanguage } from '@shared/voice'

import type { SETTINGS_SECTION_IDS } from './settings.constants'

/** Разделы окна настроек IDE - пункты меню слева, из списка в порядке меню. */
export type SettingsSection = (typeof SETTINGS_SECTION_IDS)[number]

/** Единица напоминания о звонке в настройках: в календаре оно - минутами. */
export type ReminderUnit = 'minutes' | 'hours' | 'days'

/** Проба голоса языка в настройках: образец готовится или звучит. Одна проба за раз. */
export type VoicePreview = { language: VoiceLanguage; phase: 'loading' | 'playing' }

/** Пояс в выборе Settings → Calendar: чем он назван и по каким словам находится. */
export type TimeZoneOption = {
  timeZone: string
  city: string
  /** Страна; у UTC её нет. */
  country: string
  /** Большой город: стоит в пустом поиске и первым среди равных. */
  isMajor: boolean
  /** Слова поиска, свёрнутые, без повторов. */
  words: readonly string[]
}
