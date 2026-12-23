/**
 * Отказы BrowserAgent словами модели: вкладки ещё нет, ссылка на вкладку из прошлого запуска
 * Chrome или на вкладку, у которой теперь другой заголовок.
 */

/** Вкладки нет; закрылись с концом прошлого хода - их адреса: модель помнит работу, а не вкладку. */
export const noTab = (closed: readonly string[] = []): string =>
  closed.length
    ? `Your tabs closed when your last turn ended: ${closed.join(' , ')}. Open the page again with "open". Next time call leave_open for a tab the user or you still need after the turn.`
    : 'No tab yet: open one with "open" or take a tab reference with "take".'

/** Вкладку закрыли не мы: человек (её одну или всю группу) или сама страница. */
export const tabGone = (tabId: number, url: string): string =>
  `Tab ${tabId} (${url || 'blank'}) is gone: the user or the page closed it. Open it again only if the task still needs it.`

/** Агент вернулся к вкладке, которую оставлял человеку: отметка снята. */
export const workingAgain = (tabId: number): string =>
  `You left tab ${tabId} for the user and now work in it again: it closes when this turn ends. If the user still needs it after that, call leave_open again.`

export const staleReference = (tabId: number) =>
  `This tab reference is from an earlier Chrome session: Chrome restarted since, and tab ${tabId} may now be a different tab. Ask the user to copy a fresh reference (right-click the page, Copy tab reference for AI), or pick the tab from "tabs".`

export const otherTitle = (tabId: number, now: string, wanted: string) =>
  `Tab ${tabId} is now "${now}", not "${wanted}": the reference looks stale. Check "tabs" or ask the user for a fresh reference.`
