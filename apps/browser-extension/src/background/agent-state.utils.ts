import { isAgentGroup, HOST_CHANNELS } from '@agentic-workstation/browser-protocol/protocol'
import type { TabOwner, HostChannel } from '@agentic-workstation/browser-protocol/protocol'

/**
 * Что расширение помнит о вкладках агентов (ADR 0040, 0273), чистыми данными - решения о том, что
 * закрыть, принимают функции ниже, их держит тест.
 */

/** Своя вкладка агента: группа, в которой её открыли, последний адрес и номер связи. */
export type OwnTab = {
  groupId: number
  url: string
  generation: number
  /** Вкладка проверки задания (ADR 0241): активной ей быть нельзя. */
  hidden?: true
  /** Агент оставил её человеку: кто и когда. */
  left?: { owner: TabOwner; at: number }
}

/** Вкладки, открытые агентами одной IDE, по id. */
export type ChannelState = { tabs: Record<string, OwnTab> }

/** Общая группа: id живёт до перезапуска Chrome, имя и цвет - узнать её после, даже переименованную. */
export type SharedGroup = { id: number; title: string; color: string }

export type AgentState = Record<HostChannel, ChannelState> & { group: SharedGroup | null }

export const emptyState = (): AgentState => ({
  installed: { tabs: {} },
  dev: { tabs: {} },
  group: null,
})

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/**
 * Состояние из storage.local: чужое или битое - пустое, а не исключение в сервис-воркере. Прежняя
 * сборка держала имена групп у каждой IDE - они не нужны: такие группы узнаются по виду имени.
 */
export const parseAgentState = (value: unknown): AgentState => {
  const state = emptyState()

  if (!isObject(value)) return state

  for (const channel of HOST_CHANNELS) {
    const stored = value[channel]

    if (isObject(stored) && isObject(stored['tabs'])) {
      state[channel].tabs = { ...(stored['tabs'] as ChannelState['tabs']) }
    }
  }

  const { group } = value

  if (isObject(group) && typeof group['id'] === 'number') state.group = group as SharedGroup

  return state
}

/** Все вкладки агентов обеих IDE: id → запись. */
export const ownTabs = (state: AgentState): Map<number, OwnTab> =>
  new Map(
    HOST_CHANNELS.flatMap((channel) =>
      Object.entries(state[channel].tabs).map(([id, tab]) => [Number(id), tab] as const),
    ),
  )

/** Что сделать с вкладкой агента, которую IDE больше не держит. */
export type OrphanAction = { tabId: number; close: boolean }

/**
 * Вкладки агента, о которых IDE не знает: из прежних связей (generation меньше нынешней) и не
 * в сводке сессий. Вкладка ещё в своей группе - закрыть; человек вытащил её из группы - она
 * его, только забыть. Оставленную человеку перезапуск IDE не трогает: её закроет IDE или срок
 * (expiredTabs). live - вкладки Chrome сейчас (id → группа), пропавшие уже закрыты.
 */
export const orphanTabs = (
  state: ChannelState,
  held: ReadonlySet<number>,
  generation: number,
  live: ReadonlyMap<number, number>,
): OrphanAction[] =>
  Object.entries(state.tabs).flatMap(([id, tab]) => {
    const tabId = Number(id)

    if (tab.left || tab.generation >= generation || held.has(tabId) || !live.has(tabId)) return []

    return [{ tabId, close: live.get(tabId) === tab.groupId }]
  })

/** Сколько вкладка, оставленная человеку, ждёт его внимания. */
export const LEFT_TAB_MS = 24 * 60 * 60_000

type LiveTab = Pick<chrome.tabs.Tab, 'id' | 'active' | 'groupId' | 'lastAccessed'>

/**
 * Оставленные человеку вкладки, к которым он сутки не подходил. Срок - от последнего взгляда:
 * форма, которую он начал дописывать вчера, вчерашней и считается. Открытая сейчас ждёт дальше.
 */
export const expiredTabs = (
  state: AgentState,
  live: readonly LiveTab[],
  now: number,
): OrphanAction[] => {
  const own = ownTabs(state)

  return live.flatMap((tab) => {
    const mine = tab.id === undefined ? undefined : own.get(tab.id)

    if (tab.id === undefined || !mine?.left || tab.active) return []
    if (now - Math.max(mine.left.at, tab.lastAccessed ?? 0) < LEFT_TAB_MS) return []

    return [{ tabId: tab.id, close: tab.groupId === mine.groupId }]
  })
}

/** Следы агентов прошлого запуска Chrome: id вкладок и групп он раздаёт заново. */
export type AgentTraces = { group: SharedGroup | null; urls: Set<string> }

/** Адрес вкладки, оставленной человеку, следом не считается: её после перезапуска не закрывают. */
export const agentTraces = (state: AgentState): AgentTraces => {
  const tabs = [...ownTabs(state).values()]
  const left = new Set(tabs.filter((tab) => tab.left).map((tab) => tab.url))

  return {
    group: state.group,
    urls: new Set(tabs.map((tab) => tab.url).filter((url) => !left.has(url))),
  }
}

type NamedGroup = { id: number; title?: string | undefined; color: string }

/**
 * Группы агентов среди восстановленных Chrome: общая, прежние «AW · проект» и общая, которую
 * человек переименовал. Их вкладки закрываются, если адрес был у вкладки агента, иначе выходят из
 * группы: человек мог перетащить туда свою.
 */
export const restoredGroups = <T extends NamedGroup>(
  groups: readonly T[],
  known: SharedGroup | null,
): T[] =>
  groups.filter(
    (group) =>
      isAgentGroup(group) ||
      (known !== null &&
        known.title !== '' &&
        group.title === known.title &&
        group.color === known.color),
  )
