import type { BrowserWindow } from 'electron'

import { isWindowHidden } from '../app-profile'

/**
 * Поднять окно IDE: человек нажал кнопку там, где окна не видно (баннер ОС, телефон). Спрятанная
 * копия агента (ADR 0322) не показывается и тогда: её работа не должна вставать поверх его окон.
 */
export const raiseWindow = (window: BrowserWindow | null) => {
  if (isWindowHidden()) return

  if (window?.isMinimized()) window.restore()
  window?.show()
  window?.focus()
}
