import type { VoiceLanguage } from '@shared/voice'

/**
 * Слово чипа «продолжить» (ADR 0165) на языке человека: оно уходит агенту так, будто человек
 * набрал его сам, поэтому это не текст интерфейса и не i18n - интерфейс IDE только английский,
 * а пишет человек на своём языке. Повелительное на «ты», как пишут агенту в чат.
 */
export const CONTINUE_WORDS: Record<VoiceLanguage, string> = {
  en: 'Continue',
  ru: 'Продолжай',
  es: 'Continúa',
  pt: 'Continue',
  fr: 'Continue',
  de: 'Mach weiter',
  it: 'Continua',
  nl: 'Ga door',
  hi: 'जारी रखो',
  ja: '続けて',
}

/** Язык не узнался (в разговоре одни пути и команды) - язык интерфейса. */
export const CONTINUE_FALLBACK: VoiceLanguage = 'en'

/**
 * Сколько последних своих сообщений человека читать, пока язык не станет ясен: короткое «ok»
 * языка не скажет, а старый разговор мог идти на другом.
 */
export const CONTINUE_LANGUAGE_MESSAGES = 5
