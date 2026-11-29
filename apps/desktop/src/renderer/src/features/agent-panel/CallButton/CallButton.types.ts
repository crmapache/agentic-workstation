import type { VoiceUnavailable } from '@shared/voice'

export type CallButtonProps = {
  projectPath: string
  /** null - вкладка пустая, разговора ещё нет: звонок откроет новый. */
  conversationId: string | null
}

/**
 * Что сейчас с кнопкой микрофона: голос недоступен (почему), свободна (может ли звонок показывать
 * на экране), звонок идёт в этом разговоре или в другом.
 */
export type CallButtonState =
  | { kind: 'unavailable'; reason: VoiceUnavailable }
  | { kind: 'idle'; canShow: boolean }
  | { kind: 'here'; callId: string }
  | { kind: 'elsewhere' }

/** Ключ подсказки кнопки микрофона в каждом её состоянии. */
export type CallButtonLabel =
  | `voice.unavailable.${VoiceUnavailable}`
  | 'voice.startTitle'
  | 'voice.startTitleShow'
  | 'voice.endTitle'
  | 'voice.busyElsewhere'
