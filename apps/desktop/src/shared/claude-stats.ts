/**
 * Статистика и ачивки панели Claude Code: что главный процесс отдаёт окну (вкладка
 * Statistics, строка меню). Книга одна на машину (main/claude/stats): дни всех проектов
 * вместе, минуты проектов объединены, а не сложены. Окно считает диапазоны (сегодня, 7,
 * 30 дней, всё время) само - из дней, без похода в главный процесс.
 */

/** Счётчики и суммы дня: два проекта за один день складываются. */
export const STATS_SUM_FIELDS = [
  'turns',
  'prompts',
  'sessions',
  'forks',
  'phonePrompts',
  'phoneActions',
  'earlyPrompts',
  'latePrompts',
  'quickTurns',
  'longTurns',
  'edits',
  'linesAdded',
  'linesRemoved',
  'singleLineEdits',
  'testTurns',
  'permissionsAsked',
  'permissionsAllowed',
  'permissionsDenied',
  'editsRefused',
  'plansApproved',
  'todosDone',
  'attachments',
  'quotes',
  'historian',
  'watched',
  'turnMillis',
] as const

/** Отметки наибольшего: самая большая правка двух проектов - большая из двух, не сумма. */
export const STATS_MAX_FIELDS = [
  'maxTurnsInHour',
  'biggestEdit',
  'maxFilesInTurn',
  'mcpConnected',
  'plugins',
  'longestSession',
  'longestStretch',
  'maxForksInTree',
  'maxDepth',
  'longestTurnMillis',
] as const

export type StatsSumField = (typeof STATS_SUM_FIELDS)[number]

export type StatsMaxField = (typeof STATS_MAX_FIELDS)[number]

export type StatsCountField = StatsSumField | StatsMaxField

/** День машины: все проекты вместе, только растущие цифры. */
export type StatsDay = Record<StatsCountField, number> & {
  /** «2026-08-26» по календарю машины. */
  date: string
  /** Минуты в панели - объединение минут проектов. */
  minutes: number
  /** Минуты по часам дня, полночь первой: 24 числа. */
  hours: number[]
  /** Разных файлов, тронутых правками за день. */
  filesTouched: number
  /** Сколько раз кончилось пятичасовое окно лимита (каждое окно - раз). */
  ranOutFiveHour: number
  /** Цена ходов по ценам API, доллары. */
  cost: number
  /** Вызовы инструментов по имени (MCP - одним именем). */
  tools: Record<string, number>
  /** Ходы по семейству модели: Opus, Sonnet… */
  models: Record<string, number>
}

/** Проект книги: имя и минуты по дням - для карточки «куда ушли часы». Путь не ходит. */
export type StatsProject = { key: string; name: string; minutes: Record<string, number> }

/** Ачивки по группам - в порядке экрана. Правила - в главном процессе, слова - в окне. */
export const ACHIEVEMENT_GROUPS = [
  {
    id: 'habit',
    items: [
      'steady-hand',
      'month-straight',
      'quarter',
      'weekend-crew',
      'early-riser',
      'night-shift',
      'full-week',
      'second-wind',
      'two-hundred',
      'a-year-in',
      'home-for-the-holidays',
    ],
  },
  {
    id: 'hours',
    items: [
      'hours-in-panel',
      'deep-work',
      'marathon',
      'full-day',
      'sprint',
      'quick-turn',
      'long-haul',
    ],
  },
  {
    id: 'code',
    items: [
      'first-diff',
      'lines-written',
      'big-diff',
      'surgeon',
      'refactor',
      'housekeeper',
      'test-first',
      'rollback',
    ],
  },
  {
    id: 'tools',
    items: [
      'reader',
      'grep-hound',
      'shell',
      'writer',
      'todo-keeper',
      'planner',
      'mcp',
      'plugin-shelf',
      'slash',
      'attachment',
    ],
  },
  {
    id: 'around',
    items: [
      'forked',
      'fork-master',
      'deep-tree',
      'quoted',
      'historian',
      'remote',
      'on-the-road',
      'watched',
      'ceiling',
      'thanks',
    ],
  },
] as const

export type AchievementGroupId = (typeof ACHIEVEMENT_GROUPS)[number]['id']

export type AchievementId = (typeof ACHIEVEMENT_GROUPS)[number]['items'][number]

/** Ачивка как она стоит сейчас. */
export type AchievementState = {
  id: AchievementId
  /** 0 - закрыта; иначе взятый тир, до steps. */
  tier: number
  /** Сколько планок у лестницы: пипсов на карточке столько же. */
  steps: number
  value: number
  /** Следующая планка; null - брать больше нечего. */
  target: number | null
  /** Планка, за которую взят текущий тир; null - ничего не взято. */
  line: number | null
  /** Когда взят каждый тир: тир → момент (мс). */
  earned: Record<string, number>
}

/** Всё, что рисует вкладка Statistics. */
export type StatsView = {
  /** Сегодня по календарю машины. */
  today: string
  /** Когда книга начала считать (мс); 0 - ещё ни разу. */
  since: number
  /** Проект, из которого смотрят: его строка в «куда ушли часы» выделена. */
  projectKey: string
  projects: StatsProject[]
  days: StatsDay[]
  /** Токены по дням из транскриптов CLI: 24 числа на день, полночь первой. */
  tokens: Record<string, number[]>
  /** Транскрипты читаются впервые: «ничего не потрачено» было бы враньём. */
  tokensReading: boolean
  achievements: AchievementState[]
}

/** Чем кончилось сохранение картинки: путь в Загрузках или код причины. */
export type StatsImageOutcome = { ok: true; path: string } | { ok: false; reason: 'write-failed' }
