import type { AgentPanelState } from '@shared/conversation'
import type { FeedPatch } from '@shared/conversation-feed'
import type { ConversationCall } from '@shared/panel-prefs'
import type { ProviderId } from '@shared/providers'

import type { SyncedBooks } from './synced-books'
import type { AttachmentsRuntime } from './attachments/attachment-setup'
import type { CalendarRuntime } from './calendar/calendar-setup'
import type { DefinitionService } from './definitions/definition-service'
import type { HarnessService } from './harness/harness-service'
import type { IdePrefsService } from './ide-prefs/ide-prefs-service'
import type { InboxService } from './inbox/inbox-service'
import type { LiveRuntime } from './live-view/live-setup'
import type { MemorySaverService } from './memory-saver/memory-saver-service'
import type { ProjectHarnessParts } from './project-harness/harness-desk'
import type { RemoteService } from './remote/remote-service'
import type { ScenarioService } from './scenarios/scenario-service'
import type { Statistics } from './statistics/statistics-wiring'
import type { TaskService } from './tasks/task-service'
import type { TaskWritings } from './tasks/task-writings'
import type { TrackerRuntime } from './tracker/tracker-setup'
import type { VoiceRuntime } from './voice/voice-setup'
import type { CommitPushDesk } from './git/commit-push/commit-push'

/** Возможности уровня IDE поверх провайдеров, которые поднимает startIdeFeatures. */
export type IdeFeatures = {
  scenarios: ScenarioService
  statistics: Statistics
  remote: RemoteService
  /** Задания по расписанию и уведомления IDE (ADR 0069). */
  tasks: TaskService
  inbox: InboxService
  /** ИИ пишет задание из слов человека в фоне (ADR 0213). */
  taskWritings: TaskWritings
  /**
   * «Где определено» для редактора (ADR 0061). Процесс с компилятором TypeScript поднимется первым
   * ⌘ + наведением в коде, а не со стартом IDE.
   */
  definitions: DefinitionService
  memorySaver: MemorySaverService
  /** Общие настройки IDE (Settings): сворачивание вставки, кто пишет сообщение коммита. */
  idePrefs: IdePrefsService
  /** Кнопка Commit and push в шапке: сообщение от ИИ, коммит и push. */
  commitPush: CommitPushDesk
  /** Состояние панели любого провайдера: список провайдеров, статистика, Remote Control. */
  observeState: (provider: ProviderId, state: AgentPanelState) => void
  /**
   * Живая заплатка ленты разговора любой панели: Remote Control (телефонам, которые смотрят
   * разговор) и капсула Computer.
   */
  observeFeed: (patch: FeedPatch) => void
  /** Разговор любой панели позвал человека: Remote Control будит телефон не на связи. */
  observeCall: (call: ConversationCall) => void
  /** Проекты открыли или закрыли. */
  projectsChanged: () => void
  /** Трекер задач (ADR 0101) с облаком (ADR 0102) и карточками в очередях сценариев. */
  tracker: TrackerRuntime
  /** Голосовой режим (ADR 0104): звонок из панели и с телефона. */
  voice: VoiceRuntime
  /** Календарь звонков (ADR 0114): источники, синк, накладки. */
  calendar: CalendarRuntime
  /** Харнесс провайдеров (ADR 0185): скан с диска и карточки от служебного ИИ. */
  harness: HarnessService
  projectHarness: ProjectHarnessParts
  /** Книги облачного аккаунта: хранилище, артефакты, настройки и само облако. */
  synced: SyncedBooks
  /** Файлы, которые ИИ прикладывает людям: замок проектов и проверка (ADR 0302). */
  attachments: AttachmentsRuntime
  /** Живая картинка работы ИИ (ADR 0310) и её записи (ADR 0311). */
  live: LiveRuntime
  /** Выход из IDE: связь с телефонами гаснет, прогоны пишутся остановленными, база закрывается. */
  shutdown: () => Promise<void>
}
