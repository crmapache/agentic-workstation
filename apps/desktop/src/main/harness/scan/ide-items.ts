import type { ProviderId } from '@shared/providers'

import type { FoundItem, IdeConnector } from './found-item'
import { foundItem } from './found-item'
import { tokensOf } from './harness-markdown'
import { connectorItems } from './mcp-items'

/** Как IDE передаёт свои указания провайдеру: к системному промпту, указаниями разработчика, файлом профиля. */
export type IdeBriefing = { text: string; how: string }

/**
 * Пояс и время человека IDE дописывает к указаниям каждого разговора. Само время в отпечаток не
 * идёт - иначе карточка «менялась» бы каждую минуту.
 */
const LOCAL_TIME_NOTE =
  "The IDE also adds the person's time zone and the current local time, so the model shows times in their zone."

/**
 * Уровень IDE у провайдера (ADR 0185): указания, которые IDE даёт разговорам панели, и
 * коннекторы проекта - других MCP у провайдера в IDE нет (ADR 0029).
 */
export const ideItems = (
  provider: ProviderId,
  briefing: IdeBriefing,
  connectors: readonly IdeConnector[],
): FoundItem[] => [
  foundItem({
    provider,
    level: 'ide',
    kind: 'instructions',
    name: 'Agentic Workstation briefing',
    trigger: { type: 'always' },
    rawDescription: briefing.text || LOCAL_TIME_NOTE,
    startTokens: tokensOf(briefing.text) + tokensOf(LOCAL_TIME_NOTE),
    content: [
      `Instructions Agentic Workstation gives every chat of this provider (${briefing.how}):`,
      briefing.text,
      LOCAL_TIME_NOTE,
    ]
      .filter(Boolean)
      .join('\n\n'),
  }),
  ...connectorItems(provider, connectors),
]
