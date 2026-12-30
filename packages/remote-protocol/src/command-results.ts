import type { CommandName } from './commands'
import type {
  SearchWire,
  AiSearchWire,
  AsideAnswerWire,
  RewindOutcomeWire,
  RewindPreviewWire,
  SlashCommandsWire,
  FleetTranscriptWire,
} from './conversation-wire-types'
import type { ComputerWire } from './desk-wire-types'
import type { GitDiffWire, CommitPushWire, GitChangesWire } from './git-wire-types'
import type { InboxListWire } from './inbox-wire-types'
import type { RecordingWire, RecordingMapWire } from './live-wire-types'
import type { AccountsWire, ConnectorsWire } from './machine-wire-types'
import type {
  TrackerSentWire,
  TrackerAppliedWire,
  CalendarSourcesWire,
} from './planning-edit-wire-types'
import type {
  CalendarWire,
  TrackerCardWire,
  TrackerBoardWire,
  TrackerTasksWire,
  TrackerNumbersWire,
} from './planning-wire-types'
import type {
  DraftWire,
  ShelvesWire,
  StepLogWire,
  ScenarioWire,
  SavedDraftWire,
} from './scenario-wire-types'
import type { TasksWire, TaskRunWire, TaskChatWire } from './task-wire-types'
import type { VaultWire } from './vault-wire-types'
import type {
  HistoryWire,
  FeedPageWire,
  MessageImageWire,
  OpenedConversationWire,
} from './wire-types'

/** Новый разговор: id его вкладки - телефон сразу переходит в него. */
export type NewConversationWire = { conversationId: string }

/** Сценарий поставлен в очередь: куда - телефон переходит на очередь. */
export type StartedScenarioWire = { queueId: string; itemId: string }

/** Разговор удалён: complete false - что-то осталось на диске (ADR 0155). */
export type DeletedWire = { complete: boolean }

/**
 * Что IDE отвечает на каждую команду телефона - одна карта на весь протокол, по ней типизирован
 * клиент телефона вместо приведений на месте. Карта по всем командам: новая команда без строки
 * не соберётся. unknown - телефон данных ответа не читает (итог - «сделано» или отказ).
 */
type Results = {
  // Машина.
  'projects.open': unknown
  'accounts.list': AccountsWire
  'accounts.use': AccountsWire
  'accounts.rename': AccountsWire
  'accounts.forget': AccountsWire
  'accounts.logout': AccountsWire
  'connectors.list': ConnectorsWire
  'connectors.reconnect': ConnectorsWire
  'computer.control': ComputerWire | null
  // Календарь и трекер (ADR 0232).
  'calendar.events': CalendarWire
  'calendar.sync': unknown
  'tracker.board': TrackerBoardWire
  'tracker.card': TrackerCardWire
  'tracker.numbers': TrackerNumbersWire
  'tracker.tasks': TrackerTasksWire
  // Правка трекера и календаря (ADR 0259).
  'tracker.apply': TrackerAppliedWire
  'tracker.send': TrackerSentWire
  'calendar.markOverlap': unknown
  'calendar.sources': CalendarSourcesWire
  'calendar.saveSource': unknown
  'calendar.patchSource': unknown
  'calendar.removeSource': unknown
  'calendar.syncSource': unknown
  // Задания по расписанию (ADR 0259).
  'tasks.list': TasksWire
  'tasks.run': TaskRunWire
  'tasks.log': StepLogWire
  'tasks.runNow': unknown
  'tasks.setEnabled': unknown
  'tasks.skipNext': unknown
  'tasks.stop': unknown
  'tasks.tell': unknown
  'tasks.resume': unknown
  'tasks.again': unknown
  'tasks.wake': unknown
  'tasks.openChat': TaskChatWire
  // Хранилище (ADR 0260) и изменения проекта (ADR 0261).
  'vault.list': VaultWire
  'vault.fill': unknown
  'recordings.list': { recordings: RecordingWire[] }
  'recordings.map': { map: RecordingMapWire | null }
  /** Кусок файла в base64; файла больше нет - null. */
  'recordings.read': { data: string | null }
  'git.changes': GitChangesWire
  'git.diff': GitDiffWire
  'git.commitPush': CommitPushWire
  // Уведомления IDE (ADR 0245).
  'inbox.list': InboxListWire
  'inbox.act': unknown
  'inbox.dismiss': unknown
  'inbox.rate': unknown
  'inbox.read': unknown
  'inbox.remind': unknown
  'inbox.clearDone': unknown
  'inbox.tidy': unknown
  'inbox.dropTidy': unknown
  'inbox.undoTidy': unknown
  'inbox.putBack': unknown
  // Сценарии.
  'scenarios.shelves': ShelvesWire
  'scenarios.fetch': ScenarioWire
  'scenarios.duplicate': unknown
  'scenarios.delete': unknown
  'scenarios.draft': DraftWire
  'scenarios.saveDraft': SavedDraftWire
  'scenarios.cancelDraft': unknown
  'scenarios.start': StartedScenarioWire
  'scenarios.schedule': unknown
  'scenarios.unschedule': unknown
  'scenarios.queue': unknown
  'scenarios.control': unknown
  'scenarios.answer': unknown
  'scenarios.tell': unknown
  'scenarios.carryOn': unknown
  'scenarios.log': StepLogWire
  'scenarios.starRun': unknown
  'scenarios.deleteRun': unknown
  // Разговоры.
  'conversation.send': unknown
  'conversation.enqueue': unknown
  'conversation.unqueue': unknown
  'conversation.moveQueued': unknown
  'conversation.sendQueued': unknown
  'conversation.respond': unknown
  'conversation.dismiss': unknown
  'conversation.interrupt': unknown
  'conversation.forceStop': unknown
  'conversation.delete': DeletedWire
  'conversation.deleteHistory': DeletedWire
  'conversation.stopTask': unknown
  'conversation.cancelCarryOn': unknown
  'conversation.new': NewConversationWire
  'conversation.close': unknown
  'conversation.fork': OpenedConversationWire
  'conversation.pin': unknown
  'conversation.rename': unknown
  'conversation.setModel': unknown
  'conversation.setEffort': unknown
  'conversation.setFast': unknown
  'conversation.setMode': unknown
  'conversation.aside': AsideAnswerWire
  'conversation.asideCancel': unknown
  'conversation.history': HistoryWire
  'conversation.openHistory': OpenedConversationWire
  'conversation.earlier': FeedPageWire
  'conversation.image': MessageImageWire
  'conversation.commands': SlashCommandsWire
  'conversation.search': SearchWire
  'conversation.searchAi': AiSearchWire
  'conversation.searchCancel': unknown
  'conversation.rewindPreview': RewindPreviewWire
  'conversation.readFleetAgent': FleetTranscriptWire
  'conversation.rewind': RewindOutcomeWire
}

/** Ответ команды N; индекс по имени без строки в Results не соберётся. */
export type CommandResult<N extends CommandName> = { [K in CommandName]: Results[K] }[N]
