import { it, vi, expect, describe } from 'vitest'

import type { ProviderId } from '@shared/providers'
import type { ScenarioDraftOutcome } from '@shared/scenario-view'

import type { ScenarioProvider } from '../providers/scenario-provider'
import type { RunDesk } from './run-desk'
import { ScenarioShelves } from './scenario-shelves'

/** Провайдер, чей черновик пишется, пока тест его не отпустит. */
const writer = () => {
  let finish: (outcome: ScenarioDraftOutcome) => void = () => undefined
  const provider = {
    draft: vi.fn(() => new Promise<ScenarioDraftOutcome>((resolve) => (finish = resolve))),
    cancelDraft: vi.fn(),
  }

  return { provider, finish: (outcome: ScenarioDraftOutcome) => finish(outcome) }
}

describe('черновик сценария', () => {
  it('отмена идёт к провайдеру, который его пишет, даже если служебный ИИ сменили', async () => {
    const codex = writer()
    const claude = writer()
    let service: ProviderId = 'codex'
    const shelves = new ScenarioShelves({
      desk: () => ({}) as RunDesk,
      provider: (id) =>
        (id === 'codex' ? codex.provider : claude.provider) as unknown as ScenarioProvider,
      service: () => service,
      dataDir: '/tmp',
      onShelves: () => undefined,
      onWritings: () => undefined,
    })
    const drafted = shelves.draft('/p', 'd1', 'write a check', 'project')

    service = 'claude'
    shelves.cancelDraft('d1')

    expect(codex.provider.cancelDraft).toHaveBeenCalledWith('d1')
    expect(claude.provider.cancelDraft).not.toHaveBeenCalled()

    codex.finish({ ok: false, error: '', cancelled: true })
    await drafted
    shelves.cancelDraft('d1')

    expect(codex.provider.cancelDraft).toHaveBeenCalledTimes(1)
  })
})
