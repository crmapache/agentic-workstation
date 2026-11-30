import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { MicCaptureOptions } from './mic-capture'
import { startMicLine } from './mic-line'

/** Захват без звука: какой вход открыт и как сказать, что его поток кончился. */
const opened: Array<{ deviceId: string | null; end: () => void; stopped: boolean }> = []

vi.mock('./mic-capture', () => ({
  startMicCapture: (_onFrame: unknown, options: MicCaptureOptions) => {
    const capture = {
      deviceId: options.deviceId ?? null,
      end: () => options.onEnded?.(),
      stopped: false,
    }

    opened.push(capture)

    return Promise.resolve({
      stop: () => {
        capture.stopped = true
      },
      setMuted: () => undefined,
    })
  },
}))

type Device = { kind: MediaDeviceKind; deviceId: string; label: string }

const input = (deviceId: string, label: string): Device => ({
  kind: 'audioinput',
  deviceId,
  label,
})

/** Устройства окна: список меняет тест, devicechange - его же команда. */
const media = () => {
  let devices: Device[] = []
  const events = new EventTarget()

  vi.stubGlobal('navigator', {
    mediaDevices: {
      enumerateDevices: () => Promise.resolve(devices),
      addEventListener: (type: string, listener: EventListener) =>
        events.addEventListener(type, listener),
      removeEventListener: (type: string, listener: EventListener) =>
        events.removeEventListener(type, listener),
    },
  })

  return {
    set: (next: Device[]) => {
      devices = next
    },
    change: () => events.dispatchEvent(new Event('devicechange')),
  }
}

const settle = async () => {
  for (let step = 0; step < 20; step += 1) await Promise.resolve()
}

const BUILT_IN = input('built-in', 'MacBook Pro Microphone')
const AIRPODS = input('airpods', 'AirPods Pro')
const AIRPODS_FIRST = input('default', 'Default - AirPods Pro')
const BUILT_IN_FIRST = input('default', 'Default - MacBook Pro Microphone')

beforeEach(() => {
  opened.length = 0
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the call microphone (ADR 0154)', () => {
  it('opens the chosen microphone, and the system one while it is not connected', async () => {
    const devices = media()

    devices.set([BUILT_IN_FIRST, BUILT_IN, AIRPODS])
    await startMicLine(() => undefined, { id: 'airpods', label: 'AirPods Pro' }, vi.fn())
    expect(opened.at(-1)?.deviceId).toBe('airpods')

    devices.set([BUILT_IN_FIRST, BUILT_IN])
    await startMicLine(() => undefined, { id: 'airpods', label: 'AirPods Pro' }, vi.fn())
    expect(opened.at(-1)?.deviceId).toBeNull()
  })

  it('moves to the chosen microphone when it is plugged in during the call, and back when it is gone', async () => {
    const devices = media()

    devices.set([BUILT_IN_FIRST, BUILT_IN])
    await startMicLine(() => undefined, { id: 'airpods', label: 'AirPods Pro' }, vi.fn())

    devices.set([BUILT_IN_FIRST, BUILT_IN, AIRPODS])
    devices.change()
    await settle()
    expect(opened.map((one) => one.deviceId)).toEqual([null, 'airpods'])
    expect(opened[0]?.stopped).toBe(true)

    // Гарнитуру выдернули: поток кончился, и список уже без неё.
    devices.set([BUILT_IN_FIRST, BUILT_IN])
    opened[1]?.end()
    devices.change()
    await settle()
    expect(opened.map((one) => one.deviceId)).toEqual([null, 'airpods', null])
  })

  it('follows the system microphone when the person changes it in the system', async () => {
    const devices = media()

    devices.set([BUILT_IN_FIRST, BUILT_IN])
    await startMicLine(() => undefined, null, vi.fn())

    devices.change()
    await settle()
    expect(opened).toHaveLength(1)

    devices.set([AIRPODS_FIRST, BUILT_IN, AIRPODS])
    devices.change()
    await settle()
    expect(opened.map((one) => one.deviceId)).toEqual([null, null])
  })

  it('stops listening to the devices when the call lets the microphone go', async () => {
    const devices = media()

    devices.set([BUILT_IN_FIRST, BUILT_IN])

    const line = await startMicLine(() => undefined, null, vi.fn())

    line.stop()
    devices.set([AIRPODS_FIRST, AIRPODS])
    devices.change()
    await settle()

    expect(opened).toHaveLength(1)
    expect(opened[0]?.stopped).toBe(true)
  })
})
