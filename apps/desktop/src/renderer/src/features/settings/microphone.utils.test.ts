import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import {
  microphoneOf,
  microphoneChoices,
  SYSTEM_MICROPHONE,
  chosenMicrophoneValue,
} from './microphone.utils'

const t = ((key: string, options?: { number?: number }) =>
  options?.number ? `${key} ${options.number}` : key) as unknown as TFunction

const DEVICES = [
  { id: 'built-in', label: 'MacBook Pro Microphone' },
  { id: 'airpods', label: 'AirPods Pro' },
]

describe('microphone choice (ADR 0154)', () => {
  it('offers the system microphone first, then the microphones of this computer', () => {
    expect(microphoneChoices(t, DEVICES, null).map((option) => option.label)).toEqual([
      'settings.voice.microphoneSystem',
      'MacBook Pro Microphone',
      'AirPods Pro',
    ])
    expect(chosenMicrophoneValue(null, DEVICES)).toBe(SYSTEM_MICROPHONE)
  })

  it('keeps a chosen microphone that is not connected, marked as such', () => {
    const saved = { id: 'yeti', label: 'Blue Yeti' }
    const options = microphoneChoices(t, DEVICES, saved)

    expect(options.at(-1)).toEqual({
      value: 'yeti',
      label: 'Blue Yeti',
      description: 'settings.voice.microphoneAway',
    })
    expect(chosenMicrophoneValue(saved, DEVICES)).toBe('yeti')
    expect(microphoneOf('yeti', DEVICES, saved)).toBe(saved)
  })

  it('marks the chosen microphone found by its name when its id changed', () => {
    const saved = { id: 'old', label: 'AirPods Pro' }

    expect(chosenMicrophoneValue(saved, DEVICES)).toBe('airpods')
    expect(microphoneChoices(t, DEVICES, saved)).toHaveLength(3)
  })

  it('names microphones Chromium has not named yet', () => {
    expect(microphoneChoices(t, [{ id: 'x', label: '' }], null)[1]?.label).toBe(
      'settings.voice.microphoneUnnamed 1',
    )
  })

  it('saves the id and the name of the picked microphone, or nothing for the system one', () => {
    expect(microphoneOf('airpods', DEVICES, null)).toEqual({ id: 'airpods', label: 'AirPods Pro' })
    expect(microphoneOf(SYSTEM_MICROPHONE, DEVICES, null)).toBeNull()
  })
})
