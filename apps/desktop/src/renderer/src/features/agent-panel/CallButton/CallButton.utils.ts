import type { VoiceView } from '@shared/voice'

import type { CallButtonLabel, CallButtonState } from './CallButton.types'

/**
 * Состояние кнопки микрофона по голосу IDE: звонок один на IDE, и его кнопка горит только в его
 * разговоре. canShow - готов ли в проекте Walkthrough: тогда в звонке можно попросить показать.
 */
export const callButtonOf = (
  voice: VoiceView,
  conversationId: string | null,
  canShow: boolean,
): CallButtonState => {
  const { capability, call } = voice

  if (call) {
    return call.conversationId === conversationId
      ? { kind: 'here', callId: call.id }
      : { kind: 'elsewhere' }
  }

  if (!capability.available) return { kind: 'unavailable', reason: capability.reason }

  return { kind: 'idle', canShow }
}

/** Ключ подсказки кнопки микрофона. */
export const callButtonLabelKey = (state: CallButtonState): CallButtonLabel => {
  switch (state.kind) {
    case 'unavailable':
      return `voice.unavailable.${state.reason}`
    case 'idle':
      return state.canShow ? 'voice.startTitleShow' : 'voice.startTitle'
    case 'here':
      return 'voice.endTitle'
    case 'elsewhere':
      return 'voice.busyElsewhere'
  }
}
