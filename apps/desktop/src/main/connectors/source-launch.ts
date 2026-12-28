import type { GoalOutbound } from '@shared/goals'

import type { SourceLaunch } from './connector-source'
import type { Launch } from './gateway/launches'

/** Процесс разговора для источника: без служебной пометки шлюза. */
export const sourceLaunch = (
  { id, projectPath, workDir, conversationId, provider, grant }: Launch,
  outbound: GoalOutbound | null = null,
): SourceLaunch => ({
  id,
  projectPath,
  workDir,
  conversationId,
  provider,
  ...(grant && { pin: grant.pin }),
  ...(outbound && { outbound }),
})
