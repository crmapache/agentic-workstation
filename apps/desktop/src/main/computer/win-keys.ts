import type { KeyPort } from './key-target'
import { PROCESS_QUERY_LIMITED_INFORMATION } from './win-input.constants'
import { winStructs } from './win-structs'

type Handle = unknown

/** Вызовы Windows для клавиатуры секрета. BOOL - int32, как во всём win-*. */
export type WinKeysNative = {
  foregroundWindow: () => Handle
  windowProcessId: (window: Handle, pid: number[]) => number
  setForegroundWindow: (window: Handle) => number
  openProcess: (access: number, inherit: number, pid: number) => Handle
  imageName: (process: Handle, flags: number, buffer: Buffer, length: number[]) => number
  closeHandle: (handle: Handle) => number
}

/** MAX_PATH в знаках UTF-16: путь программы длиннее у обычных приложений не бывает. */
const MAX_PATH = 260

/** user32 и kernel32 через koffi; на маке этого файла не зовёт никто. */
export const loadWinKeysNative = (): WinKeysNative => {
  const { koffi } = winStructs()
  const user32 = koffi.load('user32.dll')
  const kernel32 = koffi.load('kernel32.dll')

  return {
    foregroundWindow: user32.func('GetForegroundWindow', 'void *', []),
    windowProcessId: user32.func('GetWindowThreadProcessId', 'uint32', [
      'void *',
      koffi.out(koffi.pointer('uint32')),
    ]),
    setForegroundWindow: user32.func('SetForegroundWindow', 'int32', ['void *']),
    openProcess: kernel32.func('OpenProcess', 'void *', ['uint32', 'int32', 'uint32']),
    imageName: kernel32.func('QueryFullProcessImageNameW', 'int32', [
      'void *',
      'uint32',
      'void *',
      koffi.inout(koffi.pointer('uint32')),
    ]),
    closeHandle: kernel32.func('CloseHandle', 'int32', ['void *']),
  }
}

/**
 * Клавиатура Windows для секрета (ADR 0173): приложение впереди - процесс окна переднего плана,
 * id - путь его программы. Поле с фокусом здесь не проверить (ADR 0168), поэтому всегда unknown.
 * Вперёд выводится окно, которое было впереди, когда его спрашивали: Windows отдаёт передний план
 * тому, кого назовёт процесс переднего плана, а им после нажатия карточки стала IDE.
 */
export const createWindowsKeys = (load: () => WinKeysNative): KeyPort => {
  let native: WinKeysNative | null = null
  const windows = new Map<number, Handle>()
  const lib = () => (native ??= load())

  const pathOf = (pid: number): string => {
    const process = lib().openProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid)

    if (!process) return ''

    try {
      const buffer = Buffer.alloc(MAX_PATH * 2)
      const length = [MAX_PATH]

      return lib().imageName(process, 0, buffer, length)
        ? buffer.toString('utf16le', 0, (length[0] ?? 0) * 2)
        : ''
    } finally {
      lib().closeHandle(process)
    }
  }

  return {
    target: () => {
      try {
        const window = lib().foregroundWindow()
        const pid = [0]

        if (window) lib().windowProcessId(window, pid)

        const [id = 0] = pid
        const path = id ? pathOf(id) : ''

        if (!window || !id || !path) return { app: null, field: 'unknown' }

        windows.set(id, window)

        const name = (path.split('\\').at(-1) ?? path).replace(/\.exe$/i, '')

        return { app: { pid: id, id: path, name }, field: 'unknown' }
      } catch (error) {
        console.warn('[computer] не узнать, куда идёт клавиатура', error)

        return { app: null, field: 'unknown' }
      }
    },
    activate: (app) => {
      const window = windows.get(app.pid)

      try {
        return window !== undefined && lib().setForegroundWindow(window) !== 0
      } catch (error) {
        console.warn('[computer] окно не вышло вперёд', error)

        return false
      }
    },
  }
}

export const windowsKeys = createWindowsKeys(loadWinKeysNative)
