import { IS_WINDOWS } from '../platform'
import { macFilePanel } from './ax-file-panel'
import type { ComputerHand } from './computer-hand'
import { PLATFORM_KEYMAP } from './computer-keys'
import type { InputDriver } from './computer.types'
import { FileGuard } from './file-guard'
import { windowsFilePanel } from './win-file-panel'

/**
 * Файлы на экране этой машины (ADR 0302). На маке путь набирается в листе «Перейти к папке», на Windows -
 * прямо в поле имени, где фокус стоит с открытия окна.
 */
export const systemFileGuard = (
  hand: ComputerHand,
  elementAt: InputDriver['elementAt'],
): FileGuard =>
  new FileGuard({
    panel: IS_WINDOWS ? windowsFilePanel : macFilePanel,
    hand,
    keys: PLATFORM_KEYMAP,
    hasGoToFolder: !IS_WINDOWS,
    elementAt,
  })
