import type { AttachmentService } from './attachments/attachment-service'
import type { InboxService } from './inbox/inbox-service'
import type { RecordingStore } from './recordings/recording-store'
import type { StatsService } from './statistics/stats-service'
import type { PanelRegistry } from './agents/panel/panel-registry'
import type { SearchDesk } from './claude/search/search-desk'

/**
 * Следы удалённого разговора у самой IDE (ADR 0155): его слова в поиске панели Claude (копия
 * и корпус для модели), его записи в статистике, уведомления, которые он прислал, копии файлов,
 * которые он проверял для отправки людям (ADR 0302), и записи его работы в браузере и на экране
 * (ADR 0311). Сессию на
 * диске провайдера панель уже стёрла: поиск и статистика не прочтут её снова. Сбой одного не
 * держит остальные - строкой в журнал.
 */
export const eraseChatTraces = (setup: {
  panels: PanelRegistry
  search: SearchDesk
  stats: StatsService
  inbox: InboxService
  files: Pick<AttachmentService, 'shelf'>
  recordings: Pick<RecordingStore, 'forgetChat'>
}): void => {
  setup.panels.onErased((provider, { projectPath, sessionId, conversationIds }) => {
    setup.inbox.forgetChat({ provider, conversationIds, sessionId })

    const warn = (where: string) => (error: unknown) =>
      console.warn(`[erase] ${where}: разговор не забыт`, error)

    void setup.files.shelf.forget(conversationIds).catch(warn('файлы'))
    void setup.recordings.forgetChat(conversationIds, sessionId).catch(warn('записи'))

    if (!sessionId) return

    if (provider === 'claude') void setup.search.forget(projectPath, sessionId).catch(warn('поиск'))

    void setup.stats.forgetSession(provider, sessionId).catch(warn('статистика'))
  })
}
