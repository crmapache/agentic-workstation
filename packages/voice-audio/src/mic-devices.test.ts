import { it, expect, describe } from 'vitest'

import { inputsOf, pickMicrophone, defaultInputLabel } from './mic-devices'

const device = (kind: MediaDeviceKind, deviceId: string, label: string) => ({
  kind,
  deviceId,
  label,
})

const DEVICES = [
  device('audioinput', 'default', 'Default - AirPods Pro'),
  device('audioinput', 'communications', 'Communications - AirPods Pro'),
  device('audioinput', 'built-in', 'MacBook Pro Microphone'),
  device('audioinput', 'airpods', 'AirPods Pro'),
  device('audiooutput', 'speakers', 'MacBook Pro Speakers'),
]

describe('mic devices (ADR 0154)', () => {
  it('lists real microphones only: no system or communications entries and no speakers', () => {
    expect(inputsOf(DEVICES)).toEqual([
      { id: 'built-in', label: 'MacBook Pro Microphone' },
      { id: 'airpods', label: 'AirPods Pro' },
    ])
  })

  it('opens the chosen microphone by its id', () => {
    expect(pickMicrophone({ id: 'airpods', label: 'AirPods Pro' }, inputsOf(DEVICES))).toBe(
      'airpods',
    )
  })

  it('finds the chosen microphone by its name when its id changed', () => {
    expect(pickMicrophone({ id: 'old-id', label: 'AirPods Pro' }, inputsOf(DEVICES))).toBe(
      'airpods',
    )
  })

  it('falls back to the system microphone when the chosen one is not connected', () => {
    expect(pickMicrophone({ id: 'usb', label: 'Blue Yeti' }, inputsOf(DEVICES))).toBeNull()
    expect(pickMicrophone(null, inputsOf(DEVICES))).toBeNull()
  })

  it('does not match a nameless choice to a nameless microphone', () => {
    const nameless = [device('audioinput', 'x', '')]

    expect(pickMicrophone({ id: 'y', label: '' }, inputsOf(nameless))).toBeNull()
  })

  it('tells the name of the system microphone, so its change is seen', () => {
    expect(defaultInputLabel(DEVICES)).toBe('Default - AirPods Pro')
    expect(defaultInputLabel(DEVICES.slice(2))).toBeNull()
  })
})
