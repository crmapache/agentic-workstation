import type { FeedItem, ToolFeedItem } from '@shared/conversation-feed'

import { errandText } from '@agentic-workstation/feed-rules/agent-run'

/** Задание агента из вида действия вызова; не агент - пусто. */
const promptOf = (tool: ToolFeedItem): string =>
  tool.action.kind === 'agent' ? tool.action.prompt : ''

/**
 * Задание агента для карточки: как написано, но не длиннее предела - суть поручения
 * всегда в начале, а хвост инструкций читать в ленте некому (feed-rules/agent-run).
 */
export const errandOf = (tool: ToolFeedItem): string => errandText(promptOf(tool))

/** Есть ли что раскрыть: задание, шаги, флот, итог или причина закрытия. */
export const hasBody = (tool: ToolFeedItem, steps: readonly FeedItem[]): boolean =>
  Boolean(promptOf(tool)) ||
  steps.length > 0 ||
  Boolean(tool.task?.steps.length) ||
  Boolean(tool.task?.fleet) ||
  Boolean(tool.result?.text) ||
  tool.status === 'running' ||
  tool.status === 'interrupted'
