import type { ProviderId } from './providers'

/**
 * «Только проектный харнес» (ADR 0319): в проекте с этой настройкой все запуски ИИ работают без
 * личного слоя человека - его инструкций, правил, скиллов, агентов, хуков, плагинов и памяти.
 * Включает и выключает её только человек в виде Harness, ИИ её лишь видит.
 */

/** Файл в корне проекта, где человек описал харнес: меняет его только он. */
export const HARNESS_FILE = 'HARNESS.md'

/**
 * Отпечаток подтверждённого HARNESS.md (SHA-256, hex) у процессов проекта: хук и проверка
 * сверяют с ним файл. Пусто - человек ещё ничего не подтвердил. Переменной нет - проект обычный.
 */
export const HARNESS_APPROVED_ENV = 'AW_HARNESS_APPROVED_SHA256'

/** Кто умеет работать без личного слоя; остальные в таком проекте выключены. */
const HOLDS: Record<ProviderId, boolean> = {
  claude: true,
  codex: true,
  antigravity: false,
  kimi: false,
  opencode: false,
}

export const holdsProjectHarness = (provider: ProviderId): boolean => HOLDS[provider]

/**
 * Почему запуск в таком проекте не состоялся: полного уровня взамен не бывает. store - не
 * прочлась сама настройка; settings - не записались настройки запуска; journal - из прошлого
 * разговора не убралось личное; mcp - не прочлись серверы MCP или не записались коннекторы;
 * leak - провайдер всё равно видит личное; codex-sign-in - вход Codex нельзя передать чистому
 * профилю; shared-account - чужой аккаунт по ключу; provider - провайдер без личного слоя не
 * работает.
 */
export const HARNESS_REFUSALS = [
  'store',
  'settings',
  'journal',
  'mcp',
  'leak',
  'codex-sign-in',
  'shared-account',
  'provider',
] as const

export type HarnessRefusalCode = (typeof HARNESS_REFUSALS)[number]

/** missing - файла нет; new - ещё не подтверждён; changed - поменялся после подтверждения. */
export type HarnessFileStatus = 'missing' | 'new' | 'approved' | 'changed'

/** Строка разницы с подтверждённой версией; gap - пропуск неизменного. */
export type HarnessDiffRow = { kind: 'add' | 'del' | 'same' | 'gap'; line: number; text: string }

export type HarnessFileView = {
  status: HarnessFileStatus
  /** Отпечаток файла на диске: подтверждают ровно его. */
  hash: string | null
  approvedAt: number | null
  /** С подтверждённой версией; её нет или она та же - пусто. */
  diff: HarnessDiffRow[]
}

/** Хук Codex из проекта: Codex запускает только одобренные, и только в том виде, что одобрен. */
export type CodexHookView = {
  key: string
  event: string
  matcher: string
  command: string
  hash: string
  state: 'approved' | 'new' | 'changed'
}

/** Настройка проекта глазами вида Harness. */
export type ProjectHarnessView = {
  isOn: boolean
  /** Настройка проектов не прочлась: запуски отказывают, пока человек не поставит её заново. */
  isBroken: boolean
  /** Исходный проект, чья настройка действует здесь (папка - его worktree); сам проект - null. */
  origin: string | null
  file: HarnessFileView
  /** Хуки Codex проекта; выключено или Codex не ответил - null. */
  codexHooks: CodexHookView[] | null
}
