import type { Conversation } from '@shared/claude'
import type { PanelTab } from '@shared/claude-panel-tabs'

/** Вкладка полосы: разговор или вкладка панели (статистика). */
export type StripItem =
  | { kind: 'conversation'; id: string; groupId: string; conversation: Conversation }
  | { kind: 'panel'; id: string; groupId: string; tab: PanelTab }
