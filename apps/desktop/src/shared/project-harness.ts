import type { ProviderId } from './providers'

/**
 * «Только проектный харнес» (ADR 0319): в проекте с этой настройкой все запуски ИИ работают без
 * личного слоя человека - его инструкций, правил, скиллов, агентов, хуков, плагинов и памяти.
 * Включает и выключает её только человек в виде Harness, ИИ её лишь видит.
 */

/** Файл в корне проекта, где человек описал харнес: меняет его только он. */
export const HARNESS_FILE = 'HARNESS.md'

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

/** Хук Codex из проекта: событие, условие и команда. */
export type CodexHookView = { key: string; event: string; matcher: string; command: string }

/**
 * Скрипт хуков Codex проекта (ADR 0320): одна команда, сколько бы событий её ни звало. Название -
 * из карточки служебного ИИ; её ещё нет - null, и скрипт узнают по имени файла.
 */
export type HookScript = { command: string; name: string; title: string | null }

/** Настройка проекта глазами вида Harness. */
export type ProjectHarnessView = {
  isOn: boolean
  /** Настройка проектов не прочлась: запуски отказывают, пока человек не поставит её заново. */
  isBroken: boolean
  /** Исходный проект, чья настройка действует здесь (папка - его worktree); сам проект - null. */
  origin: string | null
  /** Есть ли в проекте HARNESS.md. */
  hasFile: boolean
  /** Хуки Codex проекта; выключено или Codex не ответил - null. */
  codexHooks: CodexHookView[] | null
}
