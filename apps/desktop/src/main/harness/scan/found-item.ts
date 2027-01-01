import type { HarnessItem } from '@shared/harness'
import type { ProviderId } from '@shared/providers'

import { hashOf } from './harness-files'

/**
 * Элемент, найденный на диске, - до карточки: то же, что увидит окно, плюс текст для модели,
 * отпечаток и ключи для сведения между провайдерами и уровнями.
 */
export type FoundItem = Omit<HarnessItem, 'id' | 'sharedWith' | 'card' | 'freshness'> & {
  /** Текст для модели: содержимое и всё, что меняет смысл (скрипт хука, маски правила). */
  content: string
  /** Отпечаток содержимого: по нему кэш узнаёт, что элемент уже описан. */
  hash: string
  /** Настоящий путь файла (ссылки раскрыты): один файл у разных провайдеров - общий. */
  realFile: string | null
  /**
   * Ключ одноимённых у провайдера (skill:adr, agent:reviewer): среди них работает один - по
   * старшинству уровней провайдера. null - не перекрывается (инструкции и хуки работают все).
   */
  slot: string | null
  /** Хук-команда целиком: её запускает и сама IDE, для чата на чужом аккаунте (ADR 0309). */
  hook?: FoundHook | undefined
}

export type FoundHook = {
  event: string
  matcher: string
  command: string
  timeoutMs: number
  /** Папка плагина, на которую ссылается команда. */
  vars: Readonly<Record<string, string>>
  /** Правило `if`: `Bash(git *)`; пусто - без условия. */
  only: string
}

/** Коннектор IDE, видимый в проекте: у всех провайдеров он - уровень IDE. */
export type IdeConnector = {
  serverName: string
  kind: string
  description: string
  /** Слова модели для этого проекта (ADR 0053); пусто - не заданы. */
  instructions: string
  /** Включённые инструменты. */
  tools: readonly string[]
}

/** Что скану нужно от IDE и машины. */
export type ScanContext = {
  home: string
  /** Дом Claude Code: CLAUDE_CONFIG_DIR или ~/.claude. */
  claudeHome: string
  /** Дом Codex человека: CODEX_HOME или ~/.codex. */
  codexHome: string
  /**
   * Папка данных IDE (userData): в ней свои папки настроек провайдеров, с которыми IDE их
   * поднимает (Antigravity, Kimi, OpenCode), - уровень IDE вместо домашних папок человека.
   */
  dataDir: string
  /** Проект; null - проектов нет, видны только общие уровни. */
  projectPath: string | null
  connectors: readonly IdeConnector[]
  /**
   * Проект работает только со своим харнесом (ADR 0319); обычный - null. approvedHooks - ключи
   * хуков Codex, которые человек одобрил в нынешнем виде.
   */
  only: { approvedHooks: ReadonlySet<string> } | null
  /** Файлы проекта от корня (без игнорируемых git): вложенные инструкции и маски правил. */
  projectFiles: () => Promise<readonly string[]>
}

/** Куда смотреть слежению: папка целиком или её файлы с этими именами. */
export type WatchSpec = { dir: string; recursive: boolean; names?: readonly string[] | undefined }

/** Источник харнесса одного провайдера: где лежит, куда смотреть и кто из одноимённых главный. */
export type HarnessSource = {
  provider: ProviderId
  scan: (context: ScanContext) => Promise<FoundItem[]>
  watch: (context: ScanContext) => WatchSpec[]
  /**
   * Старшинство одноимённых (один slot): меньше - главнее, null - не перекрывается. Нет функции -
   * провайдер держит одноимённые рядом (Codex показывает оба скилла).
   */
  rank?: ((item: FoundItem) => number | null) | undefined
}

/** Поля, без которых элемента нет; остальное - по умолчанию. */
type Required = Pick<
  FoundItem,
  'provider' | 'level' | 'kind' | 'name' | 'trigger' | 'rawDescription' | 'content'
>

/** Элемент с умолчаниями: без файла, группы, замечаний; отпечаток - по содержимому. */
export const foundItem = (fields: Required & Partial<FoundItem>): FoundItem => ({
  group: null,
  file: null,
  line: null,
  startTokens: 0,
  inactive: null,
  notes: [],
  realFile: fields.file ?? null,
  slot: null,
  hash: hashOf(fields.kind, fields.content),
  ...fields,
})
