import type { SearchFindRequest } from '@shared/claude-search'

/**
 * Ключи кэша React Query для данных главного процесса. Одна сущность - один ключ:
 * и запрос, и событие из главного процесса пишут в одно и то же место.
 */
export const QUERY_KEYS = {
  appInfo: ['app', 'info'],
  resourceUsage: ['app', 'resource-usage'],
  workspace: ['workspace'],
  updateStatus: ['updates', 'status'],
  directory: (projectId: string, relativePath: string) => [
    'fs',
    'directory',
    projectId,
    relativePath,
  ],
  /** Все каталоги проекта разом: сбросить дерево после смены ветки. */
  projectDirectories: (projectId: string) => ['fs', 'directory', projectId],
  /** Файлы проекта и найденный текст - для поиска везде. */
  projectFiles: (projectId: string) => ['search', 'files', projectId],
  textSearch: (projectId: string, query: string) => ['search', 'text', projectId, query],
  gitHead: (projectId: string) => ['git', 'head', projectId],
  gitBranches: (projectId: string) => ['git', 'branches', projectId],
  gitPushInfo: (projectId: string) => ['git', 'push-info', projectId],
  /** PR ветки: другая ветка - другой ключ, ответ gh для старой не подставится. */
  gitPullRequest: (projectId: string, branch: string) => ['git', 'pull-request', projectId, branch],
  /** Ключ мутации pull: «git занят» видят все, кто зовёт действия git проекта. */
  gitPull: (projectId: string) => ['git', 'pull', projectId],
  /** Разговоры с Claude Code и лента каждого (ADR 0009). */
  claudeState: ['claude', 'state'],
  claudeFeed: (conversationId: string) => ['claude', 'feed', conversationId],
  claudeHistory: (projectId: string) => ['claude', 'history', projectId],
  claudeTodayTokens: ['claude', 'todayTokens'],
  /** Вопросы сбоку (/btw) вкладки: цепочку держит главный процесс, ответы - событием. */
  claudeAside: (conversationId: string) => ['claude', 'aside', conversationId],
  /** Где панель искала CLI и что с путём руками (экран «Claude Code not found»). */
  claudeCliSearch: ['claude', 'cliSearch'],
  /** Статистика и ачивки (книга машины); projectId - откуда смотрят: его строка выделена. */
  claudeStats: ['claude', 'stats'],
  claudeStatsOf: (projectId: string | null) => ['claude', 'stats', projectId],
  /** Команды и скиллы проекта с диска - для подсказки «/» до первого хода. */
  claudeCommands: (projectId: string) => ['claude', 'commands', projectId],
  /** Файлы настроек Claude Code проекта и его собственные настройки (/config). */
  claudeProjectSettings: (projectId: string) => ['claude', 'project-settings', projectId],
  claudeConfig: (projectId: string) => ['claude', 'config', projectId],
  /** Вложения отзыва (их держит главный процесс) и отладочный отчёт к нему. */
  claudeFeedback: ['claude', 'feedback'],
  claudeFeedbackReport: (conversationId: string | null) => [
    'claude',
    'feedback-report',
    conversationId,
  ],
  mcpServers: (conversationId: string) => ['claude', 'mcp', conversationId],
  pluginCatalog: (projectId: string) => ['claude', 'plugins', projectId],
  /** Картинка за чипом: place - место картинки строкой, whole - целиком, а не превью. */
  claudePicture: (projectId: string, place: string, whole: boolean) => [
    'claude',
    'picture',
    projectId,
    place,
    whole,
  ],
  claudeImage: (conversationId: string, messageId: string, index: number) => [
    'claude',
    'image',
    conversationId,
    messageId,
    index,
  ],
  /**
   * Разговор агента флота с диска. Состояние агента в ключе: прочитанный на бегу
   * транскрипт ответа не содержит, кончившийся агент читается заново - один раз.
   */
  claudeFleetAgent: (conversationId: string, agentId: string, state: string) => [
    'claude',
    'fleet-agent',
    conversationId,
    agentId,
    state,
  ],
  /** Набранный поиск по разговорам: запрос со всем, что меняет ответ (search.queries). */
  claudeSearch: (request: SearchFindRequest) => [
    'claude',
    'search',
    request.projectId,
    request.sessionId,
    request.scope,
    request.query,
    request.matchCase,
    request.wholeWords,
  ],
  claudeRewindPreview: (conversationId: string, messageId: string) => [
    'claude',
    'rewind-preview',
    conversationId,
    messageId,
  ],
  /** Сценарии проекта: полки, прошлые прогоны, расписание, очередь (хаб). По пути проекта: события несут его. */
  claudeScenarios: (projectPath: string) => ['claude', 'scenarios', projectPath],
  /** Идущие прогоны проекта сводками - раз в секунду. */
  claudeScenarioLive: (projectPath: string) => ['claude', 'scenario-live', projectPath],
  /** Запись прогона целиком - только у открытой вкладки прогона. */
  claudeScenarioRun: (runId: string) => ['claude', 'scenario-run', runId],
  /** Лог шага прогона: его разговор страницами. */
  claudeStepLog: (runId: string, key: string) => ['claude', 'step-log', runId, key],
  /** Удалённый доступ с телефона: связь, пара, устройства, кто смотрит (экран Remote access). */
  remote: ['remote', 'state'],
} as const
