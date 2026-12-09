import { it, expect, describe } from 'vitest'

import { createWindowsKeys } from './win-keys'
import type { WinKeysNative } from './win-keys'

const PATH = 'C:\\Program Files\\Microsoft\\Teams\\ms-teams.exe'

/** Windows на подделках: окно переднего плана, его процесс и путь программы. */
const windows = (over: Partial<WinKeysNative> = {}) => {
  const raised: unknown[] = []
  const native: WinKeysNative = {
    foregroundWindow: () => 'hwnd-teams',
    windowProcessId: (_window, pid) => {
      pid[0] = 4242

      return 1
    },
    setForegroundWindow: (window) => {
      raised.push(window)

      return 1
    },
    openProcess: () => 'process',
    imageName: (_process, _flags, buffer, length) => {
      buffer.write(PATH, 'utf16le')
      length[0] = PATH.length

      return 1
    },
    closeHandle: () => 1,
    ...over,
  }

  return { keys: createWindowsKeys(() => native), raised }
}

describe('windows keyboard for a vault secret', () => {
  it('names the app in front by its program; the field is never known here', () => {
    const { keys } = windows()

    expect(keys.target()).toEqual({
      app: { pid: 4242, id: PATH, name: 'ms-teams' },
      field: 'unknown',
    })
  })

  it('brings back the very window that was in front', () => {
    const { keys, raised } = windows()
    const { app } = keys.target()

    expect(app && keys.activate(app)).toBe(true)
    expect(raised).toEqual(['hwnd-teams'])
  })

  it('an app it never saw in front, a refused call or no window: no app, no raise', () => {
    const { keys } = windows({ setForegroundWindow: () => 0 })

    expect(keys.activate({ pid: 1, id: 'x', name: 'x' })).toBe(false)

    const { app } = keys.target()

    expect(app && keys.activate(app)).toBe(false)
    expect(windows({ foregroundWindow: () => null }).keys.target()).toEqual({
      app: null,
      field: 'unknown',
    })
  })
})
