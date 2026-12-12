import type { HarnessSource } from '../scan/found-item'
import { ANTIGRAVITY_SOURCE } from './antigravity/antigravity-source'
import { CLAUDE_SOURCE } from './claude/claude-source'
import { CODEX_SOURCE } from './codex/codex-source'
import { KIMI_SOURCE } from './kimi/kimi-source'
import { OPENCODE_SOURCE } from './opencode/opencode-source'

/** Источники харнесса всех провайдеров IDE (ADR 0185), в порядке вкладок вида. */
export const HARNESS_SOURCES: readonly HarnessSource[] = [
  CLAUDE_SOURCE,
  CODEX_SOURCE,
  ANTIGRAVITY_SOURCE,
  KIMI_SOURCE,
  OPENCODE_SOURCE,
]
