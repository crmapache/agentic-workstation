import type { TabOwner } from '@agentic-workstation/browser-protocol/protocol'

import { workingAgain } from './browser-agent-words'
import type { HubPort } from './browser-hub'
import type { HeldTab, BrowserSession } from './browser-sessions'

/**
 * Вкладки, которые агент оставил человеку после хода (ADR 0273): заполненная форма, черновик,
 * страница входа, где ждут его код. Отметку помнит и расширение: IDE перезапускается, а вкладка ждёт.
 */
export class LeftTabs {
  constructor(private readonly hub: HubPort) {}

  /** Оставить вкладку. false - она и так человека: взятую по ссылке IDE не закрывает. */
  leave(session: BrowserSession, tab: HeldTab): boolean {
    if (!tab.owned) return false

    tab.left = 'now'
    this.tell(tab, { id: session.id, title: session.title })

    return true
  }

  /** Агент вернулся к вкладке, которую оставил прошлым ходом: она снова рабочая. */
  workAgain(session: BrowserSession, tab: HeldTab): void {
    if (tab.left !== 'before') return

    tab.left = null
    session.notes.push(workingAgain(tab.tabId))
    this.tell(tab, null)
  }

  /** Прежняя сборка расширения отвечает отказом - его не ждут. */
  private tell(tab: HeldTab, owner: TabOwner | null): void {
    void this.hub
      .request(tab.profileKey, 'tabs.leave', { tabId: tab.tabId, owner })
      .catch(() => undefined)
  }
}
