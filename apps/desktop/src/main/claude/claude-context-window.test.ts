import { it, vi, expect, describe } from 'vitest'

import { CLAUDE_CAPABILITIES } from '@shared/panel-capabilities'
import type { PanelPrefs } from '@shared/panel-prefs'
import { DEFAULT_PANEL_PREFS } from '@shared/panel-prefs'

import { applyPrefsPatch } from '../agents/panel/panel-prefs'
import { ClaudeService } from './claude-service'

/** Служба без процессов и диска: настройки, возможности CLI и сигнал о смене окна. */
const fakeService = (prefs: Partial<PanelPrefs>, ignoresContextWindow = false) => {
  const settings = {
    prefs: { ...DEFAULT_PANEL_PREFS, ...prefs },
    apply: (patch: unknown) => {
      settings.prefs = applyPrefsPatch(settings.prefs, patch, CLAUDE_CAPABILITIES)
    },
  }
  const contextWindowChanged = vi.fn()
  const service = Object.create(ClaudeService.prototype, {
    settings: { value: settings },
    cli: { value: { ignoresContextWindow } },
    panel: { value: { contextWindowChanged } },
    getState: { value: () => ({}) },
  }) as ClaudeService

  return { service, settings, contextWindowChanged }
}

describe('окно контекста у службы Claude (ADR 0267)', () => {
  it('процессы поднимаются заново, только когда поменялось само окно', () => {
    const { service, contextWindowChanged } = fakeService({ contextWindow: 500_000 })

    service.setPrefs({ shareEditor: false })
    service.setPrefs({ contextWindow: 500_000 })
    expect(contextWindowChanged).not.toHaveBeenCalled()

    service.setPrefs({ contextWindow: 400_000 })
    service.setPrefs({ contextWindow: null })
    expect(contextWindowChanged).toHaveBeenCalledTimes(2)
  })

  it('негодное число не сохраняется и никого не трогает', () => {
    const { service, settings, contextWindowChanged } = fakeService({ contextWindow: 500_000 })

    expect(() => service.setPrefs({ contextWindow: 99_999 })).toThrow()
    expect(settings.prefs.contextWindow).toBe(500_000)
    expect(contextWindowChanged).not.toHaveBeenCalled()
  })

  it('CLI без флага: выбор хранится, но никуда не идёт и процессов не трогает', () => {
    const { service, settings, contextWindowChanged } = fakeService({}, true)

    service.setPrefs({ contextWindow: 500_000 })

    expect(settings.prefs.contextWindow).toBe(500_000)
    expect(service.contextWindow).toBeNull()
    expect(contextWindowChanged).not.toHaveBeenCalled()
  })
})
