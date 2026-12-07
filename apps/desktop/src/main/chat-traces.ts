import type { InboxService } from './inbox/inbox-service'
import type { StatsService } from './statistics/stats-service'
import type { PanelRegistry } from './agents/panel/panel-registry'
import type { SearchDesk } from './claude/search/search-desk'

/**
 * Следы удалённого разговора у самой IDE (ADR 0155): его слова в поиске панели Claude (копия
 * и корпус для модели), его записи в статистике и уведомления, которые он прислал. Сессию на
 * диске провайдера панель уже стёрла: поиск и статистика не прочтут её снова. Сбой одного не
 * держит остальные - строкой в журнал.
 */
export const eraseChatTraces = (setup: {
  panels: PanelRegistry
  search: SearchDesk
  stats: StatsService
  inbox: InboxService
}): void => {
  setup.panels.onErased((provider, { projectPath, sessionId, conversationIds }) => {
    setup.inbox.forgetChat({ provider, conversationIds, sessionId })

    if (!sessionId) return

    const warn = (where: string) => (error: unknown) =>
      console.warn(`[erase] ${where}: разговор не забыт`, error)

    if (provider === 'claude') void setup.search.forget(projectPath, sessionId).catch(warn('поиск'))

    void setup.stats.forgetSession(provider, sessionId).catch(warn('статистика'))
  })
}
