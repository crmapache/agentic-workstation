import type { AgentPanelState } from '@shared/conversation'
import type { FeedPatch } from '@shared/conversation-feed'
import type { PanelCapabilities } from '@shared/panel-capabilities'
import type { ConversationCall } from '@shared/panel-prefs'

import type { HarnessPolicies } from '../project-harness/project-harness'
import type { JsonFile } from '../storage/json-file'
import type { StoredAcpAccount } from './acp-account'
import type { AcpAgent } from './acp-agent'

export type AcpPanelEvents = {
  onState: (state: AgentPanelState) => void
  onFeed: (patch: FeedPatch) => void
  onCall: (call: ConversationCall) => void
}

export type AcpPanelOptions = {
  agent: AcpAgent
  capabilities: PanelCapabilities
  /** Папка панели в userData: в ней своя папка агента и пустая папка пробной сессии. */
  root: string
  version: string
  /** Проекты «только проектный харнес» (ADR 0319): агент ACP в них не работает. */
  harness: HarnessPolicies
  /** Кто вошёл - между запусками IDE (агент сам этого не говорит). */
  accountFile: JsonFile<StoredAcpAccount>
}
