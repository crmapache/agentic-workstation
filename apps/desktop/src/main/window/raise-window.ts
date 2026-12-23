import type { BrowserWindow } from 'electron'

/** Поднять окно IDE: человек нажал кнопку там, где окна не видно (баннер ОС, телефон). */
export const raiseWindow = (window: BrowserWindow | null) => {
  if (window?.isMinimized()) window.restore()
  window?.show()
  window?.focus()
}
