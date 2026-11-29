import { it, expect, describe } from 'vitest'

import type { VoiceView, VoiceCallView } from '@shared/voice'
import { DEFAULT_VOICE_SETTINGS } from '@shared/voice'

import { callButtonOf, callButtonLabelKey } from './CallButton.utils'

const CALL: VoiceCallView = {
  id: 'call1',
  conversationId: 'c1',
  provider: 'claude',
  origin: 'desktop',
  screen: 'ready',
  state: 'listening',
  tool: null,
  heard: '',
  muted: false,
  language: null,
  agentBusy: false,
  startedAt: 0,
}

const voice = (patch: Partial<VoiceView>): VoiceView => ({
  settings: DEFAULT_VOICE_SETTINGS,
  key: { saved: true, hint: 'abcd' },
  capability: { available: true },
  call: null,
  ...patch,
})

describe('кнопка микрофона в поле ввода', () => {
  it('свободна: подсказка говорит, можно ли попросить показать на экране', () => {
    expect(callButtonLabelKey(callButtonOf(voice({}), 'c1', true))).toBe('voice.startTitleShow')
    expect(callButtonLabelKey(callButtonOf(voice({}), null, false))).toBe('voice.startTitle')
  })

  it('горит и кладёт трубку только в разговоре звонка', () => {
    expect(callButtonOf(voice({ call: CALL }), 'c1', true)).toEqual({
      kind: 'here',
      callId: 'call1',
    })
    expect(callButtonOf(voice({ call: CALL }), 'c2', true)).toEqual({ kind: 'elsewhere' })
    expect(callButtonOf(voice({ call: CALL }), null, true)).toEqual({ kind: 'elsewhere' })
  })

  it('голос не настроен - почему, из настроек', () => {
    const off = voice({ capability: { available: false, reason: 'noKey' } })

    expect(callButtonLabelKey(callButtonOf(off, 'c1', true))).toBe('voice.unavailable.noKey')
  })

  it('звонок с телефона в этом разговоре кладётся и отсюда, даже с выключенным голосом', () => {
    const off = voice({ capability: { available: false, reason: 'off' }, call: CALL })

    expect(callButtonOf(off, 'c1', false).kind).toBe('here')
  })
})
