import type { HookScript, ProjectHarnessView } from './project-harness'
import type { ProviderId } from './providers'

/**
 * Харнесс провайдеров ИИ (ADR 0185): всё, чем провайдер вооружён в проекте, - инструкции,
 * правила, скиллы, агенты, команды, хуки, MCP, плагины, разрешения и память. Главный процесс
 * находит их на диске без модели, а служебный ИИ пишет к ним карточки по кнопке Sync.
 */

/**
 * Уровни от общего к частному: встроенное в провайдера, политика организации, человек, плагины,
 * IDE, проект, папки внутри проекта.
 */
export const HARNESS_LEVELS = [
  'builtin',
  'policy',
  'user',
  'plugin',
  'ide',
  'project',
  'folder',
] as const

export type HarnessLevel = (typeof HARNESS_LEVELS)[number]

/** Виды в порядке, в каком они стоят внутри уровня: сначала то, что в контексте всегда. */
export const HARNESS_KINDS = [
  'instructions',
  'rule',
  'memory',
  'skill',
  'command',
  'agent',
  'hook',
  'mcp',
  'plugin',
  'permissions',
] as const

export type HarnessKind = (typeof HARNESS_KINDS)[number]

/**
 * Когда элемент попадает в работу модели - факт из самого файла, без ИИ: всегда в контексте,
 * при работе с файлами по маскам или в папке, по команде и (или) по решению модели, на событие
 * хука, инструментами MCP, настройкой.
 */
export type HarnessTrigger =
  | { type: 'always' }
  | { type: 'paths'; globs: string[] }
  | { type: 'folder'; folder: string }
  | { type: 'invoke'; command: string | null; model: boolean }
  | { type: 'event'; event: string; matcher: string }
  | { type: 'tools' }
  | { type: 'settings' }

/**
 * Почему элемент лежит на диске, но в разговорах IDE не работает: IDE отдаёт MCP только своими
 * коннекторами (ADR 0029); IDE поднимает провайдера со своей папкой настроек; провайдер в IDE
 * этого не умеет (промпты Codex); папке проекта провайдер не доверяет; выключен в настройках;
 * перекрыт одноимённым элементом другого уровня; проект работает только со своим харнесом, и
 * личное в нём отрезано (project-only) или провайдер выключен целиком (provider-off, ADR 0319).
 */
export type HarnessInactive =
  | { reason: 'ide-mcp' }
  | { reason: 'ide-home' }
  | { reason: 'ide-unsupported' }
  | { reason: 'untrusted' }
  | { reason: 'disabled' }
  | { reason: 'project-only' }
  | { reason: 'provider-off' }
  | { reason: 'shadowed'; by: HarnessLevel }

/**
 * Замечание без модели: файл, на который ссылается хук или импорт, не найден; у скилла или
 * агента нет описания (модель не узнает, когда его брать); маски правила не задевают ни одного
 * файла проекта; провайдер пропускает файл (нет обязательного поля); текст длиннее предела, и
 * провайдер читает только начало (limit - байты).
 */
export type HarnessNote =
  | { type: 'missing-file'; path: string }
  | { type: 'no-description' }
  | { type: 'no-match' }
  | { type: 'ignored'; field: string }
  | { type: 'over-limit'; limit: number }

/** Карточка элемента: название, суть одной-двумя фразами и что он делает по шагам. */
export type HarnessCard = { title: string; summary: string; details: string[] }

/**
 * Откуда карточка: fresh - ИИ описал это содержимое; changed - содержимое поменялось, а на
 * экране прежняя карточка до Sync; new - карточки ещё нет, видно описание из файла.
 */
export type HarnessFreshness = 'fresh' | 'changed' | 'new'

export type HarnessItem = {
  /** Постоянный между сканами: провайдер, уровень, вид, файл и имя. */
  id: string
  provider: ProviderId
  level: HarnessLevel
  kind: HarnessKind
  /** Исходное имя: /adr, PreToolUse · Bash, CLAUDE.md › Docker. */
  name: string
  /** Группа внутри уровня: плагин, файл инструкций, папка. Нет - null. */
  group: string | null
  /** Файл, который открыть; у элемента без файла (коннектор, указание IDE) - null. */
  file: string | null
  /** Строка начала в файле (раздел инструкций); нет - null. */
  line: number | null
  trigger: HarnessTrigger
  /** Описание из самого файла - видно, пока ИИ не написал карточку. */
  rawDescription: string
  /** Примерно токенов в контексте с первого сообщения; 0 - грузится по требованию. */
  startTokens: number
  inactive: HarnessInactive | null
  notes: HarnessNote[]
  /** Тот же файл читают и другие провайдеры. */
  sharedWith: ProviderId[]
  card: HarnessCard | null
  freshness: HarnessFreshness
}

/**
 * Почему Sync не дописал карточки: провайдер служебной работы не ответил (нет CLI, лимит,
 * отказ), ответил не по схеме, или часть пачек не вышла.
 */
export type HarnessSyncFailure = 'provider' | 'answer' | 'partial'

export type HarnessSync =
  | { status: 'idle' }
  | { status: 'running'; done: number; total: number }
  | { status: 'failed'; failure: HarnessSyncFailure; failed: number }

/** Что ждёт ИИ: элементы без карточки и с устаревшей, по одному на содержимое. */
export type HarnessPending = { added: number; changed: number }

export type HarnessState = {
  /** Проект, чей харнесс показан; null - только общие уровни (проектов нет). */
  projectPath: string | null
  items: HarnessItem[]
  /** Язык карточек (код BCP 47): выбирается на виде, по умолчанию язык интерфейса. */
  language: HarnessLanguage
  pending: HarnessPending
  sync: HarnessSync
  /** «Только проектный харнес» и HARNESS.md этого проекта (ADR 0319); проекта нет - null. */
  only: ProjectHarnessView | null
  /** Скрипты хуков Codex этого проекта: чем назвать строки в `only.codexHooks` (ADR 0320). */
  hookScripts: HookScript[]
}

/** Языки карточек на выбор: имена окно берёт у Intl.DisplayNames, своих строк им не нужно. */
export const HARNESS_LANGUAGES = [
  'en',
  'ru',
  'es',
  'pt',
  'de',
  'fr',
  'it',
  'uk',
  'pl',
  'tr',
  'zh',
  'ja',
  'ko',
] as const

export type HarnessLanguage = (typeof HARNESS_LANGUAGES)[number]

/** Язык интерфейса IDE: карточки на нём, пока человек не выбрал другой. */
export const DEFAULT_HARNESS_LANGUAGE: HarnessLanguage = 'en'

export const isHarnessLanguage = (value: unknown): value is HarnessLanguage =>
  typeof value === 'string' && (HARNESS_LANGUAGES as readonly string[]).includes(value)
