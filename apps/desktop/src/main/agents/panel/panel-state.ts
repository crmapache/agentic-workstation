import { isAbsolute } from 'node:path'

import type {
  CutShort,
  ForkOrigin,
  TitleSource,
  TurnOutcome,
  Conversation,
  QueuedMessage,
  PermissionMode,
} from '@shared/conversation'
import { isWorking, TITLE_SOURCES, CUT_SHORT_STATES } from '@shared/conversation'
import type { PanelCapabilities } from '@shared/panel-capabilities'
import type { PanelPrefs } from '@shared/panel-prefs'

import { parseMessageDraft } from '../conversation/message-draft'
import type { ClosedTab } from './closed-tabs'
import { parseClosed } from './closed-tabs'
import type { PrefsRules } from './panel-prefs'
import { parsePanelPrefs } from './panel-prefs'

/**
 * Что о разговоре хранится на диске: остальное живёт, пока жив процесс. Очередь -
 * тоже: в ней бывают сообщения, которые так и не ушли, а поле ввода их уже отдало.
 */
export type StoredConversation = Pick<
  Conversation,
  | 'id'
  | 'projectPath'
  | 'sessionId'
  | 'title'
  | 'model'
  | 'effort'
  | 'permissionMode'
  | 'queue'
  | 'fork'
  | 'updatedAt'
> &
  StoredTabFields

/** Поля вкладки моложе файла: в старом файле их нет, умолчания - во freshConversation. */
type StoredTabFields = {
  titleSource?: TitleSource | undefined
  groupId?: string | undefined
  depth?: number | undefined
  /** На диске - был ли хоть один ход: ошибка и поломка процесса перезапуск не переживают. */
  outcome?: TurnOutcome | undefined
  /** Быстрый режим ездит с разговором (а новая вкладка стартует без него). */
  fastMode?: boolean | undefined
  /** Последний процесс шёл без личного слоя (ADR 0319): смену скажет строка в ленте. */
  harnessOnly?: boolean | undefined
  /** Закреплена (зона закреплённых в начале полосы); нет - нет. */
  pinned?: boolean | undefined
  /**
   * Контекст на последнем известном шаге: вернувшаяся вкладка с длинным разговором не
   * стоит на «ctx 0%», пока процесс не поднят. Без окна цифры не пишутся.
   */
  context?: StoredContext | undefined
  /**
   * Работу оборвал уход IDE (ADR 0165): из файла открытых вкладок - и то, что работало при
   * последней записи (toOpenStored). Нет - не обрывал.
   */
  cutShort?: CutShort | undefined
}

/** Занятое и окно контекста на диске. */
export type StoredContext = { tokens: number; window: number }

export type StoredPanel = {
  /** В порядке полосы вкладок. */
  conversations: StoredConversation[]
  /** Закрытые человеком вкладки всех проектов: вернуть их можно и после перезапуска. */
  closed: ClosedTab[]
  activeByProject: Record<string, string>
  /** Настройки панели (экран Settings). */
  prefs: PanelPrefs
  /** Имена команд, которые CLI назвал последними, - по папке проекта (cli/project-commands.ts). */
  commandsByProject: Record<string, string[]>
}

/** Новая вкладка разговора со свежими полями хода. */
export const freshConversation = (stored: StoredConversation): Conversation => ({
  ...stored,
  // Вкладка из старого файла: имя было у разговора, который уже шёл, - его дала модель.
  titleSource: stored.titleSource ?? (stored.title ? 'llm' : 'default'),
  groupId: stored.groupId ?? stored.id,
  depth: stored.depth ?? 0,
  // Ошибка и поломка процесса перезапуск не переживают: процесса того уже нет.
  outcome: (stored.outcome ?? (stored.title ? 'done' : 'none')) === 'none' ? 'none' : 'done',
  backgroundWork: false,
  status: 'idle',
  activeModel: null,
  usage: {
    contextTokens: stored.context?.tokens ?? 0,
    contextWindow: stored.context?.window ?? 0,
  },
  pending: null,
  pendingCount: 0,
  turnStartedAt: null,
  stopRequestedAt: null,
  workStartedAt: null,
  workPausedMs: 0,
  error: null,
  cutShort: stored.cutShort,
})

export const toStored = (conversation: Conversation): StoredConversation => ({
  id: conversation.id,
  projectPath: conversation.projectPath,
  sessionId: conversation.sessionId,
  title: conversation.title,
  titleSource: conversation.titleSource,
  groupId: conversation.groupId,
  depth: conversation.depth,
  outcome: conversation.outcome,
  model: conversation.model,
  effort: conversation.effort,
  permissionMode: conversation.permissionMode,
  queue: conversation.queue.map((item) => ({ ...item, imageCount: 0 })),
  fork: conversation.fork,
  updatedAt: conversation.updatedAt,
  // Просьба «выключить» тоже хранится: у Codex она перебивает уровень из его настроек.
  ...(conversation.fastMode !== undefined && { fastMode: conversation.fastMode }),
  ...(conversation.harnessOnly === true && { harnessOnly: true }),
  ...(conversation.pinned === true && { pinned: true }),
  ...(conversation.usage.contextWindow > 0 && {
    context: { tokens: conversation.usage.contextTokens, window: conversation.usage.contextWindow },
  }),
  ...(conversation.cutShort && { cutShort: conversation.cutShort }),
})

/**
 * Открытая вкладка в файл панели (ADR 0165): работающий разговор пишется оборванным. Файл
 * переписывается после каждого изменения, поэтому после выхода, сбоя или перезагрузки IDE с
 * диска встаёт оборванным ровно то, что работало в последний момент. Закрытая вкладка так не
 * пишется (toStored): её работу остановил человек, а не уход IDE.
 */
export const toOpenStored = (conversation: Conversation): StoredConversation =>
  isWorking(conversation) ? { ...toStored(conversation), cutShort: 'due' } : toStored(conversation)

/**
 * Как читать файл панели: уровни усилия и режимы провайдера и можно ли вкладке быть без id
 * сессии (у Codex id потока даёт сервер на первом ходе - новая вкладка до него без id).
 */
export type ParseRules = PrefsRules & { sessionless: boolean }

/** Правила разбора из умений панели: уровни и режимы - те, что провайдер объявил (ADR 0093). */
export const panelRules = (capabilities: PanelCapabilities, sessionless: boolean): ParseRules => ({
  efforts: capabilities.efforts,
  modes: capabilities.modes,
  contextWindow: capabilities.contextWindow,
  sessionless,
})

const text = (value: unknown) => (typeof value === 'string' ? value : '')

const parseFork = (value: unknown): ForkOrigin | null => {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const sourceSessionId = text(record['sourceSessionId'])
  const at = text(record['at'])

  return sourceSessionId && at
    ? {
        sourceSessionId,
        at,
        sourceTitle: text(record['sourceTitle']),
        ...(record['whole'] === true && { whole: true }),
      }
    : null
}

const parseQueue = (value: unknown): QueuedMessage[] =>
  Array.isArray(value)
    ? value.flatMap((item: unknown) => {
        if (typeof item !== 'object' || item === null) return []

        const record = item as Record<string, unknown>
        const id = text(record['id'])
        const message = text(record['text'])

        // Картинки очереди живут в памяти и перезапуск не переживают: на диске текст и куски.
        return id && message
          ? [{ id, text: message, imageCount: 0, draft: parseMessageDraft(record['draft']) }]
          : []
      })
    : []

/** Режим с диска - из режимов провайдера; старое «manual» - это «спрашивать». */
const modeOf = (value: unknown, modes: readonly PermissionMode[]): PermissionMode =>
  modes.find((mode) => mode === (value === 'manual' ? 'default' : value)) ?? 'default'

const parseConversation = (value: unknown, rules: ParseRules): StoredConversation | null => {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const id = text(record['id'])
  const projectPath = text(record['projectPath'])
  const sessionId = text(record['sessionId'])

  if (!id || !projectPath || (!sessionId && !rules.sessionless)) return null

  const effort = rules.efforts.find((level) => level === record['effort']) ?? null
  const permissionMode = modeOf(record['permissionMode'], rules.modes)

  return {
    id,
    projectPath,
    sessionId,
    title: text(record['title']),
    model: text(record['model']) || null,
    effort,
    permissionMode,
    queue: parseQueue(record['queue']),
    fork: parseFork(record['fork']),
    updatedAt: typeof record['updatedAt'] === 'number' ? record['updatedAt'] : 0,
    ...parseTabFields(record),
  }
}

/**
 * Ранг имени, группа, итог хода, закрепление (ADR 0100: полоса на старте ставит закреплённые
 * первыми, `regroup`) и оборванная уходом IDE работа (ADR 0165); нет в файле - умолчания
 * freshConversation.
 */
const parseTabFields = (record: Record<string, unknown>) => ({
  titleSource: TITLE_SOURCES.find((source) => source === record['titleSource']),
  groupId: text(record['groupId']) || undefined,
  depth: Number.isInteger(record['depth']) ? Math.max(0, record['depth'] as number) : undefined,
  outcome: typeof record['outcome'] === 'string' ? toOutcome(record['outcome']) : undefined,
  fastMode: typeof record['fastMode'] === 'boolean' ? record['fastMode'] : undefined,
  harnessOnly: record['harnessOnly'] === true ? true : undefined,
  pinned: record['pinned'] === true ? true : undefined,
  context: parseContext(record['context']),
  cutShort: CUT_SHORT_STATES.find((state) => state === record['cutShort']),
})

const count = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0

/** Цифры контекста с диска: без окна они ничего не говорят - их нет. */
const parseContext = (value: unknown): StoredContext | undefined => {
  if (typeof value !== 'object' || value === null) return undefined

  const record = value as Record<string, unknown>
  const window = count(record['window'])

  return window > 0 ? { tokens: count(record['tokens']), window } : undefined
}

const toOutcome = (value: string): TurnOutcome => (value === 'none' ? 'none' : 'done')

/**
 * Файл панели с диска; битое или чужое - пустое, а не падение IDE. rules - правила провайдера
 * (panelRules): чужой уровень на диске - «по умолчанию», а не отказ всего файла, а вкладка без id
 * сессии остаётся только там, где провайдер её допускает.
 */
export const parseStoredPanel = (value: unknown, rules: ParseRules): StoredPanel => {
  const record =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const conversations = Array.isArray(record['conversations'])
    ? record['conversations']
        .map((item) => parseConversation(item, rules))
        .filter((item): item is StoredConversation => item !== null)
    : []
  const active =
    typeof record['activeByProject'] === 'object' && record['activeByProject'] !== null
      ? (record['activeByProject'] as Record<string, unknown>)
      : {}
  const ids = new Set(conversations.map((conversation) => conversation.id))
  const activeByProject = Object.fromEntries(
    Object.entries(active).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string' && ids.has(entry[1]),
    ),
  )

  return {
    conversations,
    closed: parseClosed(record['closed'], (item) => parseConversation(item, rules)),
    activeByProject,
    prefs: parsePanelPrefs(record['prefs'], rules),
    commandsByProject: parseCommandNames(record['commandsByProject']),
  }
}

/** Имена команд по папке проекта: чужое и битое - мимо, папка - только абсолютный путь. */
const parseCommandNames = (value: unknown): Record<string, string[]> => {
  if (typeof value !== 'object' || value === null) return {}

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(
        (entry): entry is [string, unknown[]] => isAbsolute(entry[0]) && Array.isArray(entry[1]),
      )
      .map(([path, names]) => [
        path,
        names.filter((name): name is string => typeof name === 'string' && name.length > 0),
      ]),
  )
}
