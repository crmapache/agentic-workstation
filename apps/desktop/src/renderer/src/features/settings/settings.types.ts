import type { VoiceLanguage } from '@shared/voice'

import type { SETTINGS_SECTION_IDS } from './settings.constants'

/** Разделы окна настроек IDE - пункты меню слева, из списка в порядке меню. */
export type SettingsSection = (typeof SETTINGS_SECTION_IDS)[number]

/** Единица напоминания о звонке в настройках: в календаре оно - минутами. */
export type ReminderUnit = 'minutes' | 'hours' | 'days'

/** Проба голоса языка в настройках: образец готовится или звучит. Одна проба за раз. */
export type VoicePreview = { language: VoiceLanguage; phase: 'loading' | 'playing' }
