import { Flag, Link, Workflow, CircleCheck, CalendarDays } from 'lucide-react'

import { localFormat } from '@shared/local-format'

import type { BarChartPoint } from '@agentic-workstation/ui/BarChart.types'
import type { CalendarHeatmapDay } from '@agentic-workstation/ui/CalendarHeatmap.types'
import type { MarkSteps } from '@agentic-workstation/ui/ChartTip.types'
import type { PlaqueTone } from '@agentic-workstation/ui/IconPlaque.types'
import type { NoticeTone } from '@agentic-workstation/ui/Notice.types'
import type { ProgressStep } from '@agentic-workstation/ui/ProgressBar.types'

import type {
  ChipSample,
  FileSample,
  RingSample,
  BadgeSample,
  AvatarSample,
  FileIconSample,
  ProgressSample,
  IconBadgeSample,
} from './ComponentsView.types'
import { calendarSample } from './ComponentsView.utils'

// Инициалы - данные, как у настоящих проектов (projectInitials), а не текст интерфейса.
export const AVATAR_SAMPLES: readonly AvatarSample[] = [
  { tone: 0, initials: 'AW' },
  { tone: 1, initials: 'RR' },
  { tone: 2, initials: 'SM' },
  { tone: 3, initials: 'CC' },
  { tone: 4, initials: 'LG' },
  { tone: 5, initials: 'NS' },
]

/** Чей образец (ADR 0238): значок проекта - данные, имя - текст витрины (samples.ownerName). */
export const OWNER_AVATAR: AvatarSample = { tone: 1, initials: 'RR' }

// Имена файлов и папок - данные, а не текст интерфейса. Подобраны так, чтобы были видны
// все пути выбора иконки: точное имя, длинное расширение, папка над файлом, общая иконка.
export const FILE_ICON_SAMPLES: readonly FileIconSample[] = [
  { path: 'src', kind: 'folder' },
  { path: 'src', kind: 'folder', expanded: true },
  { path: '.github', kind: 'folder' },
  { path: 'node_modules', kind: 'folder' },
  { path: 'misc', kind: 'folder' },
  { path: 'misc', kind: 'folder', expanded: true },
  { path: 'App.tsx', kind: 'file' },
  { path: 'index.ts', kind: 'file' },
  { path: 'index.test.ts', kind: 'file' },
  { path: 'main.mjs', kind: 'file' },
  { path: 'package.json', kind: 'file' },
  { path: 'tsconfig.json', kind: 'file' },
  { path: 'styles.module.scss', kind: 'file' },
  { path: 'README.md', kind: 'file' },
  { path: 'notes.md', kind: 'file' },
  { path: '.github/workflows/ci.yml', kind: 'file' },
  { path: 'pnpm-lock.yaml', kind: 'file' },
  { path: '.gitignore', kind: 'file' },
  { path: 'Dockerfile', kind: 'file' },
  { path: 'main.go', kind: 'file' },
  { path: 'app.py', kind: 'file' },
  { path: 'logo.svg', kind: 'file' },
  { path: 'signing.p12', kind: 'file' },
  { path: 'notes.zzz', kind: 'file' },
]

// В цветной плашке - как вложения сообщения: папки (обычная и с бейджем) и файлы, чей тип в
// дереве выдаёт цвет. Тон плашки - справочный, как у вложений, и акцент, как у команды.
export const FILE_ICON_TINTED_SAMPLES: readonly FileIconSample[] = [
  { path: 'UI fixes', kind: 'folder' },
  { path: 'docs', kind: 'folder' },
  { path: 'README.md', kind: 'file' },
  { path: 'src/App.tsx', kind: 'file' },
  { path: 'package.json', kind: 'file' },
  { path: 'notes.txt', kind: 'file' },
]

// Мелкие - как в строках текста ленты Claude Code.
export const FILE_ICON_SMALL_SAMPLES: readonly string[] = [
  'src/App.tsx',
  'package.json',
  'README.md',
  'styles.module.scss',
  'Dockerfile',
]

export const BADGE_SAMPLES: readonly BadgeSample[] = [
  { tone: 'success', labelKey: 'samples.active' },
  { tone: 'warning', labelKey: 'samples.warning' },
  { tone: 'danger', labelKey: 'samples.failed' },
  { tone: 'info', labelKey: 'samples.indexing' },
  { tone: 'accent', labelKey: 'samples.ahead' },
  { tone: 'neutral', labelKey: 'samples.idle' },
]

// Метки со значком - как карточка трекера (ADR 0183): срок, приоритет и ссылка мягкой плашкой,
// сценарий - значком на месте точки, его прогон - статусом.
export const ICON_BADGE_SAMPLES: readonly IconBadgeSample[] = [
  { tone: 'accent', variant: 'soft', icon: CalendarDays, labelKey: 'samples.dueToday' },
  { tone: 'danger', variant: 'soft', icon: Flag, labelKey: 'samples.priority' },
  { tone: 'neutral', variant: 'soft', icon: Link, labelKey: 'samples.link' },
  { tone: 'neutral', variant: 'marker', icon: Workflow, labelKey: 'samples.scenario' },
  { tone: 'success', variant: 'status', icon: CircleCheck, labelKey: 'samples.scenarioDone' },
]

// Обозначения клавиш - символы, а не слова: не переводятся.
export const KBD_SAMPLES: readonly (readonly string[])[] = [
  ['⌘', 'K'],
  ['⌘', '⇧', 'P'],
  ['⌥', '↵'],
  ['G', 'G'],
]

export const PROGRESS_SAMPLES: readonly ProgressSample[] = [
  { value: 0.32, tone: 'success' },
  { value: 0.18, tone: 'accent' },
  { value: 0.58, tone: 'warning' },
  { value: 0.78, tone: 'high' },
  { value: 0.93, tone: 'danger' },
]

/**
 * Ход по шагам (ADR 0231) - очередь сценариев: сделанные, идущий сам, ждущий человека, стоящий,
 * не сделанный и ещё не начатые - все тоны шагов по одному разу.
 */
export const PROGRESS_STEPS: readonly ProgressStep[] = [
  { key: '1', tone: 'success' },
  { key: '2', tone: 'success' },
  { key: '3', tone: 'neutral' },
  { key: '4', tone: 'danger' },
  { key: '5', tone: 'warning' },
  { key: '6', tone: 'accent' },
  { key: '7', tone: 'rest' },
  { key: '8', tone: 'rest' },
]

// Иконка рядом с подписью в переключателе ветки - как в шапке окна.
export const SAMPLE_ICON_SIZE = 14

// Знак закреплённой вкладки - как знак дома на настоящей вкладке проектов.
export const PINNED_TAB_ICON_SIZE = 16

export const SAMPLE_ICON_STROKE_WIDTH = 1.75

// Файлы для образца списка поиска - данные, как у настоящего проекта, не переводятся.
export const FILE_SAMPLES: readonly FileSample[] = [
  { name: 'FileTreeView.tsx', folder: 'features/file-tree/FileTreeView' },
  { name: 'file-tree.store.ts', folder: 'features/file-tree' },
  { name: 'ProjectTabs.tsx', folder: 'features/projects/ProjectTabs' },
  { name: 'tokens.css', folder: 'packages/ui/src/styles' },
]

/** Команды для списка под палец: встроенная с длинным пояснением и своя с короткой подсказкой. */
export const TOUCH_COMMAND_SAMPLES = [
  { name: 'compact', group: 'built-in' },
  { name: 'deploy', group: '' },
] as const

/**
 * Находки списка tall (поиск трекера, ADR 0264): номер и заголовок - данные, как у настоящей
 * карточки; путь и кусок найденного - текст витрины (samples.foundPaths, samples.foundSnippets).
 */
export const FOUND_SAMPLES = [
  { key: 'limits', label: '#412 Bank limits after the beta', done: false, snippet: null },
  { key: 'report', label: '#388 Weekly report for the client', done: false, snippet: 'comment' },
  { key: 'budget', label: '#301 Budget curves by campaign', done: true, snippet: 'description' },
] as const

/** Кольца лимитов: в запасе, быстрее нормы с темпом недели, почти кончилось, доплата. */
export const RING_SAMPLES: readonly RingSample[] = [
  { key: 'calm', value: 22, pace: null, tone: 'success', burning: false },
  { key: 'pace', value: 57, pace: 41, tone: 'warning', burning: false },
  { key: 'high', value: 78, pace: 52, tone: 'high', burning: false },
  { key: 'danger', value: 91, pace: null, tone: 'danger', burning: false },
  { key: 'burning', value: 100, pace: null, tone: 'accent', burning: true },
]

/** Тоны плашки иконки: смысловые, как у метки, и опознавательные - логотипов сервисов. */
export const PLAQUE_TONES: readonly PlaqueTone[] = [
  'neutral',
  'accent',
  'success',
  'warning',
  'danger',
  'info',
  'blue',
  'cyan',
  'teal',
  'green',
  'yellow',
  'orange',
  'red',
  'violet',
  'pink',
]

/** Имена пресетов под полем ввода (ADR 0096) - то, что человек называет сам, не текст интерфейса. */
export const PRESET_CHIP_SAMPLES: readonly string[] = ['Fast', 'Deep', 'Plan']

/** Сколько пресетов в ряду у образца под палец: одна, две и три плашки делят ряд поровну. */
export const PRESET_ROWS: readonly number[] = [1, 2, 3]

// Имена проектов - данные, а не текст интерфейса.
export const CHIP_SAMPLES: readonly ChipSample[] = [
  { name: 'agentic-workstation', initials: 'AW', tone: 0 },
  { name: 'roas-radar', initials: 'RR', tone: 1 },
  { name: 'web-tanks', initials: 'WT', tone: 3 },
]

/** Числа образцов графиков - коротко, как на настоящей оси: «312K», «1.2K». */
export const SAMPLE_NUMBERS = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
})

/** Токены по часам дня - образец одного ряда: тихая ночь, утро, пик после обеда. */
const HOUR_TOKENS: readonly number[] = [
  0, 0, 0, 0, 0, 0, 0, 12_400, 48_000, 132_000, 210_000, 186_000, 64_000, 98_000, 254_000, 312_000,
  280_000, 140_000, 36_000, 0, 22_000, 61_000, 18_000, 0,
]

// Часы и даты образцов - данные, как подписи шагов настоящего графика, а не текст интерфейса.
export const BAR_HOUR_SAMPLES: readonly BarChartPoint[] = HOUR_TOKENS.map((tokens, hour) => {
  const clock = `${String(hour).padStart(2, '0')}:00`

  return { key: clock, label: clock, axisLabel: hour % 4 === 0 ? clock : '', values: [tokens] }
})

/** Неделя строк руками и агентами: человек пишет мало, агенты - много, в выходные тише. */
export const BAR_DAY_SAMPLES: readonly BarChartPoint[] = [
  { key: 'mon', label: 'Mon, Nov 4', axisLabel: 'Nov 4', values: [42, 1240] },
  { key: 'tue', label: 'Tue, Nov 5', axisLabel: '', values: [118, 860] },
  { key: 'wed', label: 'Wed, Nov 6', axisLabel: 'Nov 6', values: [64, 2110] },
  { key: 'thu', label: 'Thu, Nov 7', axisLabel: '', values: [205, 1730] },
  { key: 'fri', label: 'Fri, Nov 8', axisLabel: 'Nov 8', values: [12, 940] },
  { key: 'sat', label: 'Sat, Nov 9', axisLabel: '', values: [0, 310] },
  { key: 'sun', label: 'Sun, Nov 10', axisLabel: 'Nov 10', values: [8, 0] },
]

/** Дневные множители недели по часам: будни громче, выходные (края образца) тише. */
const WEEK_DAY_SCALES: readonly number[] = [0.3, 1, 1.4, 0.8, 1.2, 0.9, 0.4]

/** Первый день недели образца - воскресенье 8 ноября 2026: выходные по обоим краям. */
const WEEK_SAMPLE_START = new Date(2026, 10, 8)

const WEEK_SAMPLE_DAY = localFormat('en-US', { month: 'short', day: 'numeric' })

/** Неделя по часам: сутки за линией, дата - под полднем, выходные - полосой. */
export const BAR_WEEK_SAMPLES: readonly BarChartPoint[] = WEEK_DAY_SCALES.flatMap((scale, day) =>
  HOUR_TOKENS.map((tokens, hour) => {
    const start = new Date(WEEK_SAMPLE_START)

    start.setDate(start.getDate() + day)
    start.setHours(hour)

    const date = WEEK_SAMPLE_DAY.format(start)
    const weekday = start.getDay()

    return {
      key: String(start.getTime()),
      label: `${date}, ${String(hour).padStart(2, '0')}:00`,
      axisLabel: hour === 12 ? date : '',
      values: [Math.round(tokens * scale)],
      shaded: weekday === 0 || weekday === 6,
      boundary: day > 0 && hour === 0,
    }
  }),
)

/** Пустой период: все шаги на месте, чисел нет. */
export const BAR_EMPTY_SAMPLES: readonly BarChartPoint[] = BAR_DAY_SAMPLES.map((point) => ({
  ...point,
  values: [0, 0],
}))

/** Подписи строк календаря: через одну, как у GitHub. */
export const CALENDAR_WEEKDAYS: readonly string[] = ['Mon', '', 'Wed', '', 'Fri', '', '']

/** Год работы: будни плотнее выходных, узор без случайности - образец один и тот же. */
export const CALENDAR_SAMPLE_DAYS: readonly CalendarHeatmapDay[] = calendarSample((index) =>
  index % 7 >= 5 ? (index % 3) * 20 : ((index * 37) % 11) * 30,
)

/** Редкие дни: тот же год, активен каждый семнадцатый. */
export const CALENDAR_SPARSE_DAYS: readonly CalendarHeatmapDay[] = calendarSample((index) =>
  index % 17 === 0 ? (index % 5) * 60 + 30 : 0,
)

/** Образец подсказки графика стоит на одной метке: стрелкам ходить некуда. */
export const CHART_TIP_STEPS: MarkSteps = { across: 1, down: null }

/** Данные единственной метки образца: не меняются, метка ищется один раз. */
export const CHART_TIP_MARKS = [0] as const

/** Варианты меню с поиском - имена поясов, данные, а не текст интерфейса. */
export const SEARCH_MENU_SAMPLES = [
  { value: 'est', label: 'Eastern Time', description: 'EST / EDT · New York' },
  { value: 'cst', label: 'Central Time', description: 'CST / CDT · Chicago' },
  { value: 'cet', label: 'Central European Time', description: 'CET / CEST · Berlin' },
  { value: 'madrid', label: 'Madrid', description: 'Spain · CET' },
] as const

/** Варианты поля выбора в витрине - имена провайдеров, как в окне запуска сценария. */
export const SELECT_SAMPLES = ['Claude Code', 'Codex', 'Gemini CLI'] as const

// Фразы образца RollingLine по порядку - ключи samples.*: короткая, длинная (режется), снова короткая.
export const ROLLING_SAMPLE_KEYS = ['rolling1', 'rolling2', 'rolling3'] as const

/** Календарь выбора дня: «сегодня» образца, начало данных и подписи - данные, а не текст. */
export const DATE_SAMPLE_TODAY = new Date(2026, 10, 14).getTime()

/** Время образца поля времени: 09:30 - минуты от полуночи. */
export const TIME_SAMPLE_AT = 9 * 60 + 30

export const DATE_SAMPLE_MIN = new Date(2026, 9, 20).getTime()

const DATE_SAMPLE_MONTH = localFormat('en-US', { month: 'long', year: 'numeric' })

const DATE_SAMPLE_DAY = localFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

export const dateSampleMonth = (ms: number): string => DATE_SAMPLE_MONTH.format(ms)

export const dateSampleDay = (ms: number): string => DATE_SAMPLE_DAY.format(ms)

export const DATE_SAMPLE_WEEKDAYS: readonly string[] = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
]

/** Карточка с отсчётом в витрине уходит быстрее настоящих: кольцо видно целиком за пару секунд. */
export const TOAST_SAMPLE_CLOSE_MS = 6_000

/** Тоны плашек образца кнопок tinted: накладка красная, жёлтая (под вопросом) и просмотренная. */
export const TINTED_SAMPLE_TONES: readonly NoticeTone[] = ['danger', 'warning', 'neutral']
