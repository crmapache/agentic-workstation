import type { VoiceCallEnd } from '@shared/voice'

type NoticeReason = 'lostLine' | 'silence' | 'keyRejected' | 'deepgram' | 'conversationGone'

/** Концы звонка, о которых сказать в углу окна: не сам положил трубку и не выход из IDE. */
export const ENDED_NOTICES: Partial<Record<VoiceCallEnd, `voice.ended.${NoticeReason}`>> = {
  lostLine: 'voice.ended.lostLine',
  silence: 'voice.ended.silence',
  keyRejected: 'voice.ended.keyRejected',
  deepgram: 'voice.ended.deepgram',
  conversationGone: 'voice.ended.conversationGone',
}

/**
 * Сигнал «трубку положили» (ADR 0140): два тона вниз, обратные «соединено». Звучит при любом
 * конце звонка из окна - человек слышит его, даже глядя в другое приложение.
 */
export const HANG_UP_TONES_HZ = [660, 440] as const

/** Шаг между тонами сигнала конца и сколько живёт его звук. */
export const HANG_UP_STEP_S = 0.16
export const HANG_UP_LIFE_MS = 700
