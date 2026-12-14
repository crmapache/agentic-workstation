import type { FleetAgentFields } from '@agentic-workstation/feed-rules/agent-run'
import type { FeedItemWire } from '@agentic-workstation/remote-protocol/wire-types'

/** Агент флота workflow по отчёту CLI, как его прислала IDE (FleetAgent окна). */
export type FleetAgentView = FleetAgentFields & {
  /** Номер в прогоне: по нему агент находится в следующем отчёте. */
  index: number
  label: string
  /** Имя транскрипта агента на диске IDE; пусто - CLI его не назвал. */
  agentId: string
  model: string
  /** Первые 400 знаков задания и ответа - их режет сам CLI. */
  prompt: string
  result: string
}

/** Фаза прогона; title пустой - агенты вне phase(), безымянной группой. */
export type FleetPhaseView = { key: string; title: string; agents: FleetAgentView[] }

/** Флот workflow по последнему отчёту CLI: фазы, агенты, строки log() скрипта и счёт. */
export type FleetView = {
  phases: FleetPhaseView[]
  log: string[]
  running: number
  done: number
  failed: number
  total: number
}

/**
 * Чей это разговор: агента флота в нём открывают и читают его запись с диска IDE. Нет - журнал
 * шага прогона: строки флота не открываются, как в окне.
 */
export type FleetReader = { agentId: string; conversationId: string }

export type AgentRunProps = {
  /** Вызов субагента или флота (Task, Agent, Workflow, агент скилла). */
  item: FeedItemWire
  reader: FleetReader | undefined
}

export type FleetListProps = {
  fleet: FleetView
  /** Прогон ещё идёт: «running» из отчёта правда только пока идёт сама задача. */
  live: boolean
  /** Сейчас по часам IDE: время идущих агентов тикает от их начала. */
  now: number
  /** Открыть агента по номеру; нет - строки не открываются. */
  onOpen: ((index: number) => void) | undefined
}

export type FleetAgentRowProps = {
  agent: FleetAgentView
  live: boolean
  now: number
  onOpen: ((index: number) => void) | undefined
}

export type FleetAgentSheetProps = {
  agent: FleetAgentView
  live: boolean
  now: number
  reader: FleetReader
  onClose: () => void
}
