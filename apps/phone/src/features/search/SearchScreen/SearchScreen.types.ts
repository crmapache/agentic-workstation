import type {
  SearchWire,
  AiSearchWire,
} from '@agentic-workstation/remote-protocol/conversation-wire-types'

/** Последний поиск экрана: набранными словами (индекс IDE) или описанием (модель). */
export type SearchResult = { kind: 'words'; data: SearchWire } | { kind: 'ai'; data: AiSearchWire }

/** Идущий поиск модели: его id (по нему отмена) и когда начался (часы телефона). */
export type AiRun = { runId: string; startedAt: number }
