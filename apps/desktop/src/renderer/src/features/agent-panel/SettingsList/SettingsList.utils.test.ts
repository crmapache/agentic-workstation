import { it, expect, describe } from 'vitest'

import type { PanelCapabilities } from '@shared/panel-capabilities'
import {
  KIMI_CAPABILITIES,
  CODEX_CAPABILITIES,
  CLAUDE_CAPABILITIES,
  OPENCODE_CAPABILITIES,
  ANTIGRAVITY_CAPABILITIES,
} from '@shared/panel-capabilities'

import { offersRow } from './SettingsList.utils'

describe('строки экрана Settings', () => {
  it('Usage meters без показаний не видна: экран открылся бы пустым', () => {
    expect(offersRow('meters', CODEX_CAPABILITIES, false)).toBe(false)
    expect(offersRow('meters', CODEX_CAPABILITIES, true)).toBe(true)
  })

  it('экраны того, чего провайдер не умеет, не видны', () => {
    expect(offersRow('presets', OPENCODE_CAPABILITIES, true)).toBe(false)
    expect(offersRow('presets', CODEX_CAPABILITIES, true)).toBe(true)
  })

  it('Context window - только у Claude: окно остальных задаётся не здесь (ADR 0267)', () => {
    const others: PanelCapabilities[] = [
      CODEX_CAPABILITIES,
      OPENCODE_CAPABILITIES,
      KIMI_CAPABILITIES,
      ANTIGRAVITY_CAPABILITIES,
    ]

    expect(offersRow('contextWindow', CLAUDE_CAPABILITIES, true)).toBe(true)
    for (const other of others) expect(offersRow('contextWindow', other, true)).toBe(false)
  })
})
