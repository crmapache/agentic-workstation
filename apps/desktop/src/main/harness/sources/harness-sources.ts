import type { ProviderId } from '@shared/providers'
import { PROVIDER_IDS } from '@shared/providers'

import type { HarnessSource } from '../scan/found-item'
import { ANTIGRAVITY_SOURCE } from './antigravity/antigravity-source'
import { CLAUDE_SOURCE } from './claude/claude-source'
import { CODEX_SOURCE } from './codex/codex-source'
import { KIMI_SOURCE } from './kimi/kimi-source'
import { OPENCODE_SOURCE } from './opencode/opencode-source'

/** Источник харнесса каждого провайдера (ADR 0185): новый провайдер без строки не соберётся. */
const SOURCES: Record<ProviderId, HarnessSource> = {
  claude: CLAUDE_SOURCE,
  codex: CODEX_SOURCE,
  antigravity: ANTIGRAVITY_SOURCE,
  kimi: KIMI_SOURCE,
  opencode: OPENCODE_SOURCE,
}

/** Источники харнесса всех провайдеров IDE, в порядке вкладок вида (порядок провайдеров). */
export const HARNESS_SOURCES: readonly HarnessSource[] = PROVIDER_IDS.map((id) => SOURCES[id])
