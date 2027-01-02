import type { FrontPort } from './front-window'
import { INPUT_MOUSE } from './win-input.constants'
import type { WinInput } from './win-inputs'
import { winStructs } from './win-structs'

/** Окно - число HWND, как у свидетеля экрана (win-scene.ts): его и сравнивают. 0 - окна нет. */
export type WinFrontNative = {
  foreground: () => number
  pid: (window: number) => number
  setForeground: (window: number) => void
  /** Отправить событие мыши от себя. */
  send: (input: WinInput) => void
}

/** Пустое событие мыши: ни движения, ни кнопки. */
const NOTHING: WinInput = {
  type: INPUT_MOUSE,
  u: { mi: { dx: 0, dy: 0, mouseData: 0, dwFlags: 0, time: 0, dwExtraInfo: 0 } },
}

/**
 * Окно впереди на Windows (ADR 0322). Передний план система отдаёт только процессу, чей ввод был
 * последним, поэтому перед просьбой - пустое событие мыши от себя (так выводит окна PowerToys).
 */
export const createWindowsFront = (load: () => WinFrontNative, ownPid: number): FrontPort => {
  let native: WinFrontNative | null = null
  const lib = () => (native ??= load())

  return () => {
    try {
      const window = lib().foreground()

      if (!window) return null

      return {
        isOwn: lib().pid(window) === ownPid,
        bringBack: () => {
          if (lib().foreground() === window) return true

          lib().send(NOTHING)
          lib().setForeground(window)

          return lib().foreground() === window
        },
        release: () => undefined,
      }
    } catch (error) {
      console.warn('[computer] окно впереди не узнать', error)

      return null
    }
  }
}

const loadWinFront = (): WinFrontNative => {
  const { koffi, INPUT } = winStructs()
  const user32 = koffi.load('user32.dll')
  const foreground = user32.func('GetForegroundWindow', 'uintptr_t', [])
  const setForeground = user32.func('SetForegroundWindow', 'int32', ['uintptr_t'])
  const sendInput = user32.func('SendInput', 'uint32', ['uint32', koffi.pointer(INPUT), 'int32'])
  const processId = user32.func('GetWindowThreadProcessId', 'uint32', [
    'uintptr_t',
    koffi.out(koffi.pointer('uint32')),
  ])

  return {
    foreground: () => Number(foreground()),
    pid: (window) => {
      const pid = [0]

      processId(window, pid)

      return pid[0] ?? 0
    },
    setForeground: (window) => void setForeground(window),
    send: (input) => void sendInput(1, input, koffi.sizeof(INPUT)),
  }
}

export const windowsFront = createWindowsFront(loadWinFront, process.pid)
