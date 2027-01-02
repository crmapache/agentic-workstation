import { join } from 'node:path'

import { app } from 'electron'

import { IS_WINDOWS } from '../platform'
import { macCursor } from './cg-cursor'
import { CURSOR_MARK_FILE } from './computer.constants'
import type { SystemCursor } from './computer.types'
import {
  fileMark,
  createWindowsCursor,
  loadWinCursorNative,
  recoverWindowsCursor,
} from './win-cursor'

/**
 * Системная стрелка этой машины. Windows: прошлый запуск мог упасть с подменёнными курсорами -
 * вернуть их человеку сразу на старте.
 */
export const systemCursor = (): SystemCursor => {
  if (!IS_WINDOWS) return macCursor

  const mark = fileMark(join(app.getPath('userData'), CURSOR_MARK_FILE))

  recoverWindowsCursor(loadWinCursorNative, mark)

  return createWindowsCursor(loadWinCursorNative, mark)
}
