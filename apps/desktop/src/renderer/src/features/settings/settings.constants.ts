/**
 * Разделы окна настроек - в порядке меню. Тип раздела выводится отсюда (settings.types.ts), а вид
 * и значок раздела - исчерпывающая таблица SECTIONS (SettingsDialog.constants.ts): раздел, которого
 * нет здесь, нет и в типе, а раздел без вида не соберётся.
 */
export const SETTINGS_SECTION_IDS = [
  'account',
  'sharing',
  'appearance',
  'chat',
  'sounds',
  'ai',
  'voice',
  'git',
  'tracker',
  'attachments',
  'calendar',
  'updates',
] as const

/** Минут в единице напоминания: в календаре оно хранится минутами. */
export const REMINDER_UNIT_MINUTES = { minutes: 1, hours: 60, days: 24 * 60 } as const

/** Каким встаёт новое напоминание: первое из этих, которого ещё нет, - час, сутки, полчаса. */
export const REMINDER_PRESETS = [60, 24 * 60, 30, 15, 5] as const
