import type { SearchFindRequest } from '@shared/claude-search'
import type { ProviderId } from '@shared/providers'
import type { StatsSource, StatsProviderFilter } from '@shared/statistics'

/**
 * Ключи кэша React Query для данных главного процесса. Одна сущность - один ключ:
 * и запрос, и событие из главного процесса пишут в одно и то же место.
 */
export const QUERY_KEYS = {
  appInfo: ['app', 'info'],
  resourceUsage: ['app', 'resource-usage'],
  workspace: ['workspace'],
  /** Доска трекера проекта IDE (ADR 0101) - по пути: id проекта меняется с каждым открытием. */
  trackerBoard: (projectPath: string) => ['tracker', 'board', projectPath],
  /**
   * Комментарии карточки (ADR 0236) - в доску не входят: перечитываются на каждую перемену доски
   * проекта (trackerCommentsOf - все карточки проекта разом).
   */
  trackerComments: (projectPath: string, cardId: string) => [
    'tracker',
    'comments',
    projectPath,
    cardId,
  ],
  trackerCommentsOf: (projectPath: string) => ['tracker', 'comments', projectPath],
  /** Найденное на доске проекта по запросу; trackerSearchOf - все запросы проекта разом. */
  trackerSearch: (projectPath: string, query: string) => ['tracker', 'search', projectPath, query],
  trackerSearchOf: (projectPath: string) => ['tracker', 'search', projectPath],
  /** Карточки доски с номерами для ссылок в чате (ADR 0313); trackerNumbersAll - всех проектов. */
  trackerNumbers: (projectPath: string) => ['tracker', 'numbers', projectPath],
  trackerNumbersAll: ['tracker', 'numbers'],
  /** Карточка или группа по адресу из чата (ADR 0317); trackerSpotsAll - все разом. */
  trackerSpot: (projectPath: string, id: string) => ['tracker', 'spot', projectPath, id],
  trackerSpotsAll: ['tracker', 'spot'],
  /** Сортировки ИИ, которые идут или отказали (ADR 0275), - всех проектов. */
  trackerSortings: ['tracker', 'sortings'],
  /** Картинка файла комментария: превью или целиком - байты не меняются, id файла один навсегда. */
  trackerFilePreview: (fileId: string, whole: boolean) => ['tracker', 'file', fileId, whole],
  /**
   * Записи хранилища секретов проекта и общие (ADR 0168) - по пути, как доска трекера. Значений
   * секретов здесь нет: открытое «глазом» живёт только в состоянии окна записи.
   */
  secrets: (projectPath: string) => ['secrets', projectPath],
  harness: (projectPath: string | null) => ['harness', projectPath ?? ''],
  /** Работает ли проект только со своим харнесом (ADR 0319): All - все проекты разом. */
  projectOnlyAll: ['project-only'],
  projectOnly: (projectPath: string | null) => ['project-only', projectPath ?? ''],
  /** Облако IDE (ADR 0102): синхронизация доски, аккаунт. */
  accountState: ['account', 'state'],
  cloudState: ['cloud', 'state'],
  /** Артефакты (ADR 0278): полка и страницы, которые пишет ИИ. */
  artifacts: ['artifacts', 'state'],
  settingsSync: ['settings-sync'] as const,
  /** Файлы, которые ИИ прикладывает людям (ADR 0302): закрытые проекты и карточка файла. */
  attachmentGuard: ['attachments', 'guard'] as const,
  attachmentCard: (id: string) => ['attachments', 'card', id],
  /** Записи работы ИИ (ADR 0311): карточки проекта и занятое ими место. */
  recordings: (projectPath: string) => ['recordings', 'project', projectPath],
  recordingsUsage: ['recordings', 'usage'] as const,
  bigItems: ['big-items'] as const,
  /** Версии артефакта; показанная - в ключе: вернули другую - список свежий. */
  artifactVersions: (id: string, shown: string) => ['artifacts', 'versions', id, shown],
  /** Обложка холста: у каждой версии своя и больше не меняется. */
  canvasCover: (id: string, version: string) => ['artifacts', 'canvasCover', id, version],
  /** Календарь звонков (ADR 0114): источники и синк. */
  calendar: ['calendar', 'state'],
  /** События календаря за период; ревизия - перечитать после перемены. */
  calendarEvents: (from: number, to: number, revision: number) => [
    'calendar',
    'events',
    from,
    to,
    revision,
  ],
  /** Встреча по адресу из чата (ADR 0317); ревизия - перечитать после перемены. */
  calendarMeeting: (key: string, revision: number) => ['calendar', 'meeting', key, revision],
  /** Календари аккаунта Google - для формы источника. */
  calendarGoogle: (connectorId: string) => ['calendar', 'google', connectorId],
  calendarSignIns: ['calendar', 'signIns'],
  calendarOverlaps: (revision: number, seen: string) => ['calendar', 'overlaps', revision, seen],
  /** Капсула Computer Use (ADR 0057): что делает ИИ на компьютере; свободен - null. */
  computerCapsule: ['computer', 'capsule'],
  computerWait: ['computer', 'wait'],
  updateStatus: ['updates', 'status'],
  /** Новые версии CLI провайдеров и их установка (ADR 0251) - по провайдеру. */
  cliUpdates: ['cliUpdates'],
  directory: (projectId: string, relativePath: string) => [
    'fs',
    'directory',
    projectId,
    relativePath,
  ],
  /** Все каталоги проекта разом: сбросить дерево после смены ветки. */
  projectDirectories: (projectId: string) => ['fs', 'directory', projectId],
  /** Избранное проекта (ADR 0266): отмеченные файлы и папки, что есть на диске. */
  favorites: (projectId: string) => ['favorites', projectId],
  /** Картинка проекта в просмотре Markdown (data URL); все картинки проекта - сбросить разом. */
  projectImage: (projectId: string, relativePath: string) => [
    'fs',
    'image',
    projectId,
    relativePath,
  ],
  projectImages: (projectId: string) => ['fs', 'image', projectId],
  /** Документ PDF вкладки (байты); все документы проекта - сбросить разом. */
  projectPdf: (projectId: string, path: string) => ['fs', 'pdf', projectId, path],
  projectPdfs: (projectId: string) => ['fs', 'pdf', projectId],
  /** Ссылки на то, что переименовывают или переносят в дереве: где и сколько. */
  fileReferences: (projectId: string, moves: string) => ['fs', 'references', projectId, moves],
  /** Что лежит в системном буфере для вставки в дерево проекта (ADR 0189). */
  fileClipboard: (projectId: string) => ['fs', 'clipboard', projectId],
  /** Картинка с сайта в просмотре Markdown - одна на окно, по адресу. */
  webImage: (url: string) => ['web', 'image', url],
  /** Файлы проекта и найденный текст - для поиска везде. */
  projectFiles: (projectId: string) => ['search', 'files', projectId],
  textSearch: (projectId: string, query: string) => ['search', 'text', projectId, query],
  gitHead: (projectId: string) => ['git', 'head', projectId],
  /** Статусы файлов по git - цвета имён в дереве; свежие присылает главный процесс. */
  gitStatus: (projectId: string) => ['git', 'status', projectId],
  /** Список изменений относительно HEAD (вид Changes); свежий присылает главный процесс. */
  gitChanges: (projectId: string) => ['git', 'changes', projectId],
  /** Счёт строк с последнего коммита (шапка); свежий присылает главный процесс. */
  gitLineStats: (projectId: string) => ['git', 'line-stats', projectId],
  /** Локальная история файла или папки ('' - проект): события, новые сверху (ADR 0045). */
  localHistory: (projectId: string, path: string) => ['history', 'list', projectId, path],
  /** Все истории проекта разом: сбросить, когда главный процесс сказал history:changed. */
  localHistories: (projectId: string) => ['history', 'list', projectId],
  /** Содержимое версии по ключу: ключ - отпечаток, версия под ним не меняется никогда. */
  historyContent: (projectId: string, key: string) => ['history', 'content', projectId, key],
  /** Файл, каким он лежит в последнем коммите, - левая сторона разницы. */
  gitHeadFile: (projectId: string, path: string) => ['git', 'head-file', projectId, path],
  /** Все файлы проекта из HEAD разом: сбросить после коммита или смены ветки. */
  gitHeadFiles: (projectId: string) => ['git', 'head-file', projectId],
  gitBranches: (projectId: string) => ['git', 'branches', projectId],
  gitPushInfo: (projectId: string) => ['git', 'push-info', projectId],
  /** PR ветки: другая ветка - другой ключ, ответ gh для старой не подставится. */
  gitPullRequest: (projectId: string, branch: string) => ['git', 'pull-request', projectId, branch],
  /** Ключ мутации pull: «git занят» видят все, кто зовёт действия git проекта. */
  gitPull: (projectId: string) => ['git', 'pull', projectId],
  /** Commit and push проекта: идёт ли - видят кнопка в шапке и поиск везде. */
  gitCommitPush: (projectId: string) => ['git', 'commitPush', projectId],
  /** Коннекторы к приложениям (ADR 0028): состояние целиком, свежее присылает главный процесс. */
  connectors: ['connectors'],
  /** Живые оболочки терминала всех проектов (ADR 0037); вышедшие убирает главный процесс. */
  terminalSessions: ['terminal', 'sessions'],
  /** Очереди сценариев всех проектов и идущие прогоны (ADR 0039). */
  scenarioQueues: ['scenarios', 'queues'],
  /** Полки, история и расписание сценариев проекта. */
  scenarioShelves: (projectId: string) => ['scenarios', 'shelves', projectId],
  /** Прогон сценария целиком - только открытый. */
  scenarioRun: (runId: string) => ['scenarios', 'run', runId],
  /** Журнал шага прогона - разговор провайдера той же лентой, что в его панели. */
  scenarioStepLog: (runId: string, key: string) => ['scenarios', 'step-log', runId, key],
  /**
   * Что сейчас в worktree очереди - для вопроса перед удалением. Событий о нём нет: за минуту
   * в worktree могли закоммитить, поэтому читается на каждое открытие вопроса.
   */
  scenarioWorktreeFacts: (queueId: string) => ['scenarios', 'worktree-facts', queueId],
  /** Сценарии, которые ИИ пишет в фоне (ADR 0213), - плашки всех проектов. */
  scenarioWritings: ['scenarios', 'writings'],
  /** Провайдеры ИИ и на месте ли они. */
  providers: ['providers'],
  /** Remote Control (ADR 0041): связь, пара и телефоны; свежий вид присылает главный процесс. */
  remote: ['remote'],
  sharing: ['sharing'],
  /** Как идёт чтение транскриптов статистики - одно на окно; свежее приносит stats:changed. */
  statsScan: ['stats', 'scan'],
  /** Все отчёты статистики разом: сбросить, когда главный процесс сказал stats:changed. */
  statsReports: ['stats', 'report'],
  /** Отчёт статистики: период в мс, чьи агенты и проект - всё, что меняет ответ. */
  statsReport: (
    from: number,
    to: number,
    source: StatsSource,
    projectId: string | null,
    provider: StatsProviderFilter,
  ) => ['stats', 'report', from, to, source, projectId, provider],
  /** MCP-серверы из конфига Claude Code для переноса: свежие на каждое открытие. */
  connectorImportCandidates: ['connectors-import', 'candidates'],
  /** Приложения ИИ на Mac, которым отдают настройку: поставили новое - видно при следующем показе. */
  connectorAgentApps: ['connectors-agent-apps'],
  /** Лента разговора работы ИИ о коннекторе: снимок - запросом, дальше - патчами события. */
  connectorAiJobFeed: (jobId: string) => ['connectors-ai-job', 'feed', jobId],
  /** Разговоры с Claude Code и лента каждого (ADR 0009). */
  /** Состояние панели провайдера (ADR 0083). */
  agentState: (provider: ProviderId) => ['agent', provider, 'state'],
  /** Звуки IDE (Settings → Sounds): чем и как громко зовут разговоры. */
  soundPrefs: ['sounds', 'prefs'],
  /** Экономия памяти (ADR 0098): выбор человека и состояние служб редактора одним снимком. */
  memorySaver: ['memory-saver'],
  serviceAi: ['serviceAi'],
  voice: ['voice'],
  idePrefs: ['idePrefs'],
  /** Задания по расписанию и сводки их прогонов (ADR 0069) - одним снимком. */
  tasks: ['tasks', 'state'],
  /** Прогон задания целиком, с отчётом. */
  taskRun: (runId: string) => ['tasks', 'run', runId],
  /** Журнал прогона - лентой разговора; у поручения - по главам (null - текущая). */
  taskLog: (runId: string, chapter: number | null = null) => ['tasks', 'log', runId, chapter],
  /** Жизнь поручения (ADR 0080): журнал модели, сон, история. Префикс - все жизни разом. */
  taskGoals: ['tasks', 'goal'],
  taskGoal: (runId: string) => ['tasks', 'goal', runId],
  /** Задания, которые ИИ пишет в фоне (ADR 0213), - плашки всех проектов. */
  taskWritings: ['tasks', 'writings'],
  /** Уведомления IDE (ADR 0069). */
  inbox: ['inbox'],
  agentFeed: (provider: ProviderId, conversationId: string) => [
    'agent',
    provider,
    'feed',
    conversationId,
  ],
  /** Элементы ленты по id выше загруженного - для полки закреплённых. */
  agentFeedItems: (provider: ProviderId, conversationId: string, itemIds: readonly string[]) => [
    'agent',
    provider,
    'feed-items',
    conversationId,
    ...itemIds,
  ],
  agentHistory: (provider: ProviderId, projectId: string) => [
    'agent',
    provider,
    'history',
    projectId,
  ],
  claudeTodayTokens: ['claude', 'todayTokens'],
  /** Вопросы сбоку (/btw) вкладки: цепочку держит главный процесс, ответы - событием. */
  claudeAside: (conversationId: string) => ['claude', 'aside', conversationId],
  /** Где панель искала CLI и что с путём руками (экран «Claude Code not found»). */
  claudeCliSearch: ['claude', 'cliSearch'],
  /** Подключения панели открытых моделей (ADR 0084): ключи окну не приходят. */
  openModelsConnections: ['openModels', 'connections'],
  /** Команды и скиллы проекта с диска - для подсказки «/» до первого хода. */
  claudeCommands: (projectId: string) => ['claude', 'commands', projectId],
  /** Файлы настроек Claude Code проекта и его собственные настройки (/config). */
  claudeProjectSettings: (projectId: string) => ['claude', 'project-settings', projectId],
  claudeConfig: (projectId: string) => ['claude', 'config', projectId],
  pluginCatalog: (projectId: string) => ['claude', 'plugins', projectId],
  /** Картинка за чипом: place - место картинки строкой, whole - целиком, а не превью. */
  claudePicture: (projectId: string, place: string, whole: boolean) => [
    'claude',
    'picture',
    projectId,
    place,
    whole,
  ],
  agentImage: (provider: ProviderId, conversationId: string, messageId: string, index: number) => [
    'agent',
    provider,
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
  agentRewindPreview: (provider: ProviderId, conversationId: string, messageId: string) => [
    'agent',
    provider,
    'rewind-preview',
    conversationId,
    messageId,
  ],
} as const
