import type { TFunction } from 'i18next'

import type { FeedItem, ToolFeedItem } from '@shared/conversation-feed'

import { agentEnd } from '@agentic-workstation/feed-rules/agent-run'

import { CLOSED_KEYS } from '../agents.constants'
import type { EndNote, JournalRow } from './AgentLog.types'

/**
 * Чем кончился агент, если не ответом, - строкой окна (правило - feed-rules/agent-run, одно с
 * телефоном): убитый агент без неё выглядел бы точь-в-точь как закончивший.
 */
export const endNoteOf = (t: TFunction, tool: ToolFeedItem): EndNote | null => {
  const end = agentEnd(tool.status, tool.closedReason, tool.task?.outcome ?? null)

  if (!end) return null

  switch (end.kind) {
    case 'closed':
      return { text: t(CLOSED_KEYS[end.reason]), tone: end.tone }
    case 'failed':
      return { text: t('agentPanel.agents.failedBeforeFinishing'), tone: end.tone }
    case 'stopped':
      return { text: t('agentPanel.agents.stoppedBeforeFinishing'), tone: end.tone }
  }
}

/** Шаги агента строками журнала: мысли подряд - одной строкой, как в ленте. */
export const journalRows = (steps: readonly FeedItem[]): JournalRow[] => {
  const rows: JournalRow[] = []

  for (const step of steps) {
    const last = rows.at(-1)

    if (step.kind === 'thinking' && last?.kind === 'thinking') last.items.push(step)
    else if (step.kind === 'thinking') rows.push({ kind: 'thinking', id: step.id, items: [step] })
    else if (step.kind === 'tool') rows.push({ kind: 'tool', id: step.id, item: step })
    else if (step.kind === 'assistant') rows.push({ kind: 'remark', id: step.id, item: step })
  }

  return rows
}
