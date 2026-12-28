import type { Point } from './computer.types'
import type { FilePanel } from './file-panel'
import { toPixels } from './win-input'
import { GA_ROOT } from './win-input.constants'
import { winStructs } from './win-structs'

/**
 * Окно выбора файла Windows: общий диалог системы - окно класса «#32770», и поле имени в нём стоит под
 * номером cmb13. У окна сохранения того же класса поле лежит глубже и под другим номером, поэтому
 * одно с другим не спутать. На живом Windows не проверялось.
 */

type Handle = unknown

export type WinPanelNative = {
  foregroundWindow: () => Handle
  windowFromPoint: (point: Point) => Handle
  ancestor: (window: Handle, flags: number) => Handle
  className: (window: Handle, buffer: Buffer, length: number) => number
  dialogItem: (window: Handle, id: number) => Handle
}

const DIALOG_CLASS = '#32770'

/** cmb13 из Dlgs.h: поле имени файла окна выбора. */
const FILE_NAME_ITEM = 0x047c

const CLASS_NAME_MAX = 64

const loadPanelNative = (): WinPanelNative => {
  const { koffi, POINT } = winStructs()
  const user32 = koffi.load('user32.dll')

  return {
    foregroundWindow: user32.func('GetForegroundWindow', 'void *', []),
    windowFromPoint: user32.func('WindowFromPoint', 'void *', [POINT]),
    ancestor: user32.func('GetAncestor', 'void *', ['void *', 'uint32']),
    className: user32.func('GetClassNameW', 'int32', ['void *', 'void *', 'int32']),
    dialogItem: user32.func('GetDlgItem', 'void *', ['void *', 'int32']),
  }
}

/** inPixels - точка экрана Electron в пикселях: Windows считает окна в них. */
export const createWindowsFilePanel = (
  load: () => WinPanelNative,
  inPixels: (point: Point) => Point,
): FilePanel => {
  let native: WinPanelNative | null = null
  const lib = () => (native ??= load())

  const isPanel = (window: Handle): boolean => {
    if (!window) return false

    const buffer = Buffer.alloc(CLASS_NAME_MAX * 2)
    const length = lib().className(window, buffer, CLASS_NAME_MAX)

    return (
      buffer.toString('utf16le', 0, length * 2) === DIALOG_CLASS &&
      Boolean(lib().dialogItem(window, FILE_NAME_ITEM))
    )
  }

  return {
    hasFocus: () => isPanel(lib().foregroundWindow()),
    isAt: (point) => {
      const window = lib().windowFromPoint(inPixels(point))

      return Boolean(window) && isPanel(lib().ancestor(window, GA_ROOT))
    },
  }
}

export const windowsFilePanel: FilePanel = createWindowsFilePanel(loadPanelNative, toPixels)
