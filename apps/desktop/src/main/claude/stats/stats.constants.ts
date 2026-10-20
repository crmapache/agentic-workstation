/** Имя книги статистики в userData: одна на машину, все проекты вместе. */
export const STATS_FILE = 'statistics.json'

/** Сколько изменение книги ждёт в памяти до записи: тикер метит минуту дважды в минуту. */
export const STATS_SAVE_MS = 15_000

/** Через сколько после изменения переоценить ачивки: скоро, но вместе с соседними изменениями. */
export const STATS_EVALUATE_MS = 2_000

/** Как часто тикер метит минуту за идущий ход. */
export const STATS_TICK_MS = 30_000

/**
 * Пауза перед сообщением окну «книга изменилась»: за ход меняется многое (вызовы, правки,
 * конец хода), окну хватит одного повода перечитать.
 */
export const STATS_NOTIFY_MS = 3_000

export const MINUTE_MS = 60_000

export const HOUR_MS = 60 * MINUTE_MS

export const DAY_MS = 24 * HOUR_MS

export const MINUTES_PER_DAY = 24 * 60

/** Ход короче полминуты - быстрый, дольше десяти минут - долгий. */
export const QUICK_TURN_MS = 30_000

export const LONG_TURN_MS = 10 * MINUTE_MS

/** Пауза между минутами разговора, которая ещё не рвёт непрерывный отрезок работы. */
export const STRETCH_BRIDGE_MINUTES = 5

/** Разговор, нетронутый месяц и дольше, при открытии из истории - находка историка. */
export const HISTORIAN_AGE_MS = 30 * DAY_MS

/** Телефон, вернувшийся так скоро после обрыва, - тот же визит, а не новый зритель. */
export const WATCH_GAP_MS = 30 * MINUTE_MS

/** Часы «рано утром» и «после полуночи»: каждый час - в одну из двух. */
export const EARLY_HOURS: readonly number[] = [5, 6, 7]

export const LATE_HOURS: readonly number[] = [0, 1, 2, 3, 4]

/** Вызовы, которые меняют файлы: их строки и файлы - в статистике правок. */
export const EDIT_TOOLS: ReadonlySet<string> = new Set([
  'Edit',
  'MultiEdit',
  'Write',
  'NotebookEdit',
])

export const WRITE_TOOL = 'Write'

export const MULTI_EDIT_TOOL = 'MultiEdit'

export const TODO_TOOL = 'TodoWrite'

/** Вызовы MCP считаются одним инструментом: имена серверов - не то, что стоит показывать. */
export const MCP_PREFIX = 'mcp__'

export const MCP_TOOL = 'MCP'

/**
 * Насколько раньше прошлого чтения начинать следующее чтение транскриптов: ответ пишется
 * чуть позже времени, которое несёт (длинный - на минуты), и чтение встык теряло бы час
 * на стыке. Двое суток - окно, которое прежний счётчик и так читал.
 */
export const TOKENS_SLACK_MS = 2 * DAY_MS

/** Неделя без единой отметки между двумя рабочими днями - «вернулся после перерыва». */
export const AWAY_DAYS = 7

/** С 24 декабря по 1 января: время, которое положено провести без панели. */
export const HOLIDAYS_FROM = { month: 12, day: 24 }

export const HOLIDAYS_TO = { month: 1, day: 1 }

/**
 * Встроенные команды CLI, в отличие от скиллов из файлов: только они идут в ачивку «Slash» -
 * свои команды человек и так знает.
 */
export const BUILT_IN_COMMANDS: ReadonlySet<string> = new Set([
  'clear',
  'compact',
  'context',
  'cost',
  'doctor',
  'effort',
  'fork',
  'help',
  'init',
  'memory',
  'model',
  'permissions',
  'plugins',
  'release-notes',
  'resume',
  'review',
  'status',
  'usage',
  'mcp',
  'config',
  'hooks',
  'agents',
  'skills',
  'rewind',
  'export',
  'stats',
  'todos',
  'bug',
  'login',
  'logout',
])

/** Способы сказать спасибо, которые идут в ачивку: звезда на GitHub и рассказать другу. */
export const THANKS_WAYS: ReadonlySet<string> = new Set(['github', 'share'])
