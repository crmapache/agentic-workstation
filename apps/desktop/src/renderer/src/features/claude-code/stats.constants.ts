import type { RangeKey } from './stats.types'

/** Месяцы для дат статистики: интерфейс по-английски, «Aug 14». */
export const MONTHS: readonly string[] = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/** Дни недели с понедельника - строки календаря. */
export const WEEKDAYS: readonly string[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** Диапазоны переключателя, сегодня первым: чаще всего ищут цифру за день, который идёт. */
export const RANGE_KEYS: readonly RangeKey[] = ['1d', '7d', '30d', 'all']

/** Длина диапазона в днях; all - с первого записанного дня. */
export const RANGE_DAYS: Record<RangeKey, number> = { '1d': 1, '7d': 7, '30d': 30, all: 0 }

/** Точек «рабочих дней» на плитке - последние две недели. */
export const DOT_DAYS = 14

/** Календарь работы: самое узкое - год недель; шире - сколько влезет, но не больше века. */
export const HEAT_WEEKS = 53

export const HEAT_WEEKS_MAX = 53 * 10

/** Ячейка календаря и зазор, как их рисует стиль: число колонок считается из них. */
export const HEAT_CELL_PX = 14

export const HEAT_GAP_PX = 4

/** Строк в «что делал агент» и «куда ушли часы». */
export const TOOL_ROWS = 5

export const PROJECT_ROWS = 5

/** Сколько часов-рекордов заметка называет по имени, прежде чем просто сосчитать их. */
export const NAMED_PEAKS = 3

/** Час панели: выше этого столбик минут не растёт - час, проведённый целиком. */
export const HOUR_MINUTES = 60

export const MILLION = 1_000_000

/** Сколько «недавно заработанного» показывает обзор. */
export const RECENT_EARNED = 4

/** Минимум ширины картинки целого экрана: плитки должны стоять по четыре в ряд. */
export const POSTER_MIN_WIDTH = 900

export const POSTER_MAX_WIDTH = 1400

/** Ширина картинки одной ачивки: размер карточки в удобной панели. */
export const POSTER_CARD_WIDTH = 420

/** Роль, которой залит фон картинки: canvas начинается прозрачным, а панель полупрозрачна. */
export const POSTER_BACKGROUND = '--color-surface-sunken'

/**
 * Метки картинки: экран статистики, спрятанные образцы шапки и подписи (их находит кнопка
 * сохранения - от карточки до экрана) и то, чему на картинке не место (кнопки сохранения).
 */
export const POSTER_SCREEN = 'data-stats-screen'

export const POSTER_HEADING = 'data-poster-heading'

export const POSTER_MARK = 'data-poster-mark'

export const POSTER_SKIP = 'data-poster-skip'

/** Сколько кнопка сохранения говорит «готово», прежде чем вернуться. */
export const SAVED_SHOWN_MS = 2_200

/** Как часто переспрашивать цифры, пока транскрипты читаются впервые. */
export const STATS_READING_REFRESH_MS = 2_000

/** Как часто окно говорит, что рука на клавиатуре в панели: книга считает по минутам. */
export const ACTIVITY_REPORT_MS = 30_000
