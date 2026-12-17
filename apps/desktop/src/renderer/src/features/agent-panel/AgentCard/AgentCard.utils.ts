import type { FeedItem, ToolFeedItem } from '@shared/conversation-feed'

import { errandText } from '@agentic-workstation/feed-rules/agent-run'

import { agentPrompt } from '../agents.utils'

/**
 * Задание агента для карточки: как написано, но не длиннее предела - суть поручения
 * всегда в начале, а хвост инструкций читать в ленте некому (feed-rules/agent-run).
 */
export const errandOf = (tool: ToolFeedItem): string => errandText(agentPrompt(tool))

/**
 * Есть ли что раскрыть: задание, шаги, флот, итог или причина закрытия. Пока модель пишет вызов,
 * раскрыть можно только задание, когда она за него взялась: агента ещё нет (ADR 0225).
 */
export const hasBody = (tool: ToolFeedItem, steps: readonly FeedItem[]): boolean => {
  if (tool.drafting) return Boolean(agentPrompt(tool))

  return (
    Boolean(agentPrompt(tool)) ||
    steps.length > 0 ||
    Boolean(tool.task?.steps.length) ||
    Boolean(tool.task?.fleet) ||
    Boolean(tool.result?.text) ||
    tool.status === 'running' ||
    tool.status === 'interrupted'
  )
}
