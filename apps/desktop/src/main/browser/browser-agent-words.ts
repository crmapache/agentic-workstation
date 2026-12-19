/**
 * Отказы BrowserAgent словами модели: вкладки ещё нет, ссылка на вкладку из прошлого запуска
 * Chrome или на вкладку, у которой теперь другой заголовок.
 */

export const NO_TAB = 'No tab yet: open one with "open" or take a tab reference with "take".'

export const staleReference = (tabId: number) =>
  `This tab reference is from an earlier Chrome session: Chrome restarted since, and tab ${tabId} may now be a different tab. Ask the user to copy a fresh reference (right-click the page, Copy tab reference for AI), or pick the tab from "tabs".`

export const otherTitle = (tabId: number, now: string, wanted: string) =>
  `Tab ${tabId} is now "${now}", not "${wanted}": the reference looks stale. Check "tabs" or ask the user for a fresh reference.`
