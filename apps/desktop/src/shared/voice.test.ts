import { it, expect, describe } from 'vitest'

import { parseVoiceSettings, DEFAULT_VOICE_SETTINGS } from './voice'

describe('voice settings: the microphone (ADR 0154)', () => {
  it('keeps the chosen microphone with its id and name', () => {
    const microphone = { id: 'abc123', label: 'AirPods Pro' }

    expect(parseVoiceSettings({ ...DEFAULT_VOICE_SETTINGS, microphone }).microphone).toEqual(
      microphone,
    )
  })

  it('takes the system microphone for nothing, a broken value or an empty id', () => {
    expect(parseVoiceSettings({}).microphone).toBeNull()
    expect(parseVoiceSettings({ microphone: 'abc' }).microphone).toBeNull()
    expect(parseVoiceSettings({ microphone: { id: '', label: 'Mic' } }).microphone).toBeNull()
    expect(parseVoiceSettings({ microphone: { id: 'abc' } }).microphone).toBeNull()
    expect(
      parseVoiceSettings({ microphone: { id: 'x'.repeat(600), label: 'Mic' } }).microphone,
    ).toBeNull()
  })
})
