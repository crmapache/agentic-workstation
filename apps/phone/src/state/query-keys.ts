/**
 * Ключи кэша React Query. Всё под ключами - зеркало того, что держит IDE (она владеет
 * состоянием, телефон только показывает), плюс список пар из хранилища телефона и то, что
 * телефон читает командой по просьбе экрана (полки, сценарий, журнал шага, история, каталог «/»,
 * картинка сообщения, откат, аккаунты и коннекторы машины, календарь, доска, карточка и задачи
 * трекера, уведомления IDE). У календаря, трекера и уведомлений в ключе - номер их версии из
 * инвентаря: сменился номер - экран перечитывает сам (ADR 0232, 0245).
 */
export const queryKeys = {
  machines: ['machines'] as const,
  inventory: (agentId: string) => ['inventory', agentId] as const,
  conversation: (agentId: string, conversationId: string) =>
    ['conversation', agentId, conversationId] as const,
  feed: (agentId: string, conversationId: string) => ['feed', agentId, conversationId] as const,
  queues: (agentId: string, scope: string) => ['queues', agentId, scope] as const,
  run: (agentId: string, runId: string) => ['run', agentId, runId] as const,
  shelves: (agentId: string, projectKey: string) => ['shelves', agentId, projectKey] as const,
  history: (agentId: string, projectKey: string, provider: string) =>
    ['history', agentId, projectKey, provider] as const,
  slashCommands: (agentId: string, conversationId: string) =>
    ['slashCommands', agentId, conversationId] as const,
  image: (agentId: string, conversationId: string, messageId: string, index: number) =>
    ['image', agentId, conversationId, messageId, index] as const,
  scenario: (agentId: string, projectKey: string, scope: string, scenarioId: string) =>
    ['scenario', agentId, projectKey, scope, scenarioId] as const,
  stepLog: (agentId: string, projectKey: string, runId: string, stepKey: string) =>
    ['stepLog', agentId, projectKey, runId, stepKey] as const,
  rewindPreview: (agentId: string, conversationId: string, messageId: string) =>
    ['rewindPreview', agentId, conversationId, messageId] as const,
  fleetAgent: (agentId: string, conversationId: string, fleetAgentId: string, state: string) =>
    ['fleetAgent', agentId, conversationId, fleetAgentId, state] as const,
  accounts: (agentId: string) => ['accounts', agentId] as const,
  connectors: (agentId: string) => ['connectors', agentId] as const,
  calendar: (agentId: string, from: number, to: number, revision: number) =>
    ['calendar', agentId, from, to, revision] as const,
  trackerBoard: (agentId: string, projectKey: string, revision: number) =>
    ['trackerBoard', agentId, projectKey, revision] as const,
  trackerCard: (agentId: string, projectKey: string, cardId: string, revision: number) =>
    ['trackerCard', agentId, projectKey, cardId, revision] as const,
  trackerNumbers: (agentId: string, projectKey: string, revision: number) =>
    ['trackerNumbers', agentId, projectKey, revision] as const,
  trackerTasks: (agentId: string, revision: number) => ['trackerTasks', agentId, revision] as const,
  /** Источники календаря с полями формы (ADR 0259): перечитываются с версией календаря. */
  calendarSources: (agentId: string, revision: number) =>
    ['calendarSources', agentId, revision] as const,
  inbox: (agentId: string, epoch: string, revision: number) =>
    ['inbox', agentId, epoch, revision] as const,
  /** Задания проекта и прогон (ADR 0259): номер перемены заданий - из инвентаря (desk.tasks). */
  jobs: (agentId: string, projectKey: string, revision: number) =>
    ['jobs', agentId, projectKey, revision] as const,
  jobRun: (agentId: string, runId: string, revision: number) =>
    ['jobRun', agentId, runId, revision] as const,
  jobLog: (agentId: string, runId: string) => ['jobLog', agentId, runId] as const,
  /** Записи работы ИИ в разговоре (ADR 0311): знак записей - из состояния разговора. */
  recordings: (agentId: string, conversationId: string, print: string) =>
    ['recordings', agentId, conversationId, print] as const,
  /** Записи хранилища (ADR 0260): номер перемены хранилища - из инвентаря (desk.vault). */
  vault: (agentId: string, projectKey: string, revision: number) =>
    ['vault', agentId, projectKey, revision] as const,
  /** Изменения проекта и разница файла (ADR 0261): номера нет - перечитываются на экране. */
  changes: (agentId: string, projectKey: string) => ['changes', agentId, projectKey] as const,
  diff: (agentId: string, projectKey: string, path: string) =>
    ['diff', agentId, projectKey, path] as const,
}
