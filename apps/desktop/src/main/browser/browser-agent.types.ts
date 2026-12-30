import type { BrowserLive } from './browser-live'
import type { ProfileOpening } from './chrome-profiles'
import type { Motion } from './human-motion'
import type { LiveTalk } from './live-talk'

/**
 * Чей вызов: процесс разговора (ключ запуска шлюза), его разговор, проект - для имени сессии
 * - и папка, где процесс работает (проект или worktree сценария): файлы с диска инструменты
 * берут только из неё.
 */
export type AgentCall = {
  launchId: string | null
  conversationId: string | null
  projectPath: string | null
  workDir: string | null
  signal?: AbortSignal | undefined
  /** Профиль, закреплённый за процессом (ADR 0114): главнее названного моделью и проектного. */
  pinnedProfile?: string | null | undefined
  /** Проект разговора прикладывает только проверенные файлы (ADR 0302). */
  guardsFiles?: boolean | undefined
  /** Имя сессии в окне расширения; нет - имя проекта. У проверок заданий своё (ADR 0241). */
  title?: string | undefined
}

/** Какую вкладку назвала модель: ссылка (профиль, метка запуска, заголовок) или номер. */
export type WantedTab = {
  profileKey: string | null
  tabId: number
  launch: string | null
  title: string | null
}

/** Что у агента подменяют: часы, срок сессии и руку - тесты, профиль проекта - коннектор. */
export type AgentOptions = {
  now?: (() => number) | undefined
  graceMs?: number | undefined
  motion?: Motion | undefined
  /** Профиль Chrome проекта по умолчанию (ADR 0053): имя или ключ; не выбран - null. */
  projectProfile?: ((projectPath: string) => string | null) | undefined
  /** Открыть окно браузера в закрытом профиле по имени (ADR 0053); нет - не открываем. */
  openProfile?: ((name: string) => Promise<ProfileOpening>) | undefined
  /** Разговор голосом: его вкладки ждут конца звонка, а не реплики (ADR 0273). */
  talk?: LiveTalk | undefined
  /** Живая картинка вкладки для окошка в чате (ADR 0310). */
  live?: BrowserLive | undefined
}
