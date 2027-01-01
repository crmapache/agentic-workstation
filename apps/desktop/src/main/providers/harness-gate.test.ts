import { it, vi, expect, describe } from 'vitest'

import { HarnessRefusal } from '../project-harness/harness-refusal'
import type { HarnessPolicies } from '../project-harness/project-harness'
import type { SessionSpec } from '../scenarios/engine/scenario-session'
import { harnessGate } from './harness-gate'
import type { ScenarioProvider } from './scenario-provider'
import type { AskOnce } from './run-stream/ask-once'

/** Затвор исполнителей в проекте «только проектный харнес» (ADR 0319). */

const policies: HarnessPolicies = {
  policyOf: (path) => {
    if (path === '/broken') throw new HarnessRefusal('store')

    return path === '/only' ? { root: path, approvedHash: '', codexHooks: {} } : null
  },
  isIsolated: (path) => path !== '/plain',
}

const providerOf = (id: ScenarioProvider['id']) => {
  const calls = {
    spawn: vi.fn(() => null),
    askOnce: vi.fn(() => Promise.resolve({ text: 'ok', output: null })),
    suggestTitle: vi.fn(() => Promise.resolve('name')),
    draft: vi.fn(() => Promise.resolve({ ok: false as const, error: 'x', cancelled: false })),
  }

  return { calls, gate: harnessGate({ id, ...calls } as unknown as ScenarioProvider, policies) }
}

const SPEC = { sessionId: 's' } as SessionSpec

const spawnIn = (gate: ScenarioProvider, projectPath: string, cwd = projectPath) =>
  new Promise<string>((resolve) => {
    const process = gate.spawn(
      SPEC,
      { cwd, projectPath },
      {
        onMessage: () => undefined,
        onControlRequest: () => undefined,
        onExit: (_code, reason) => resolve(reason),
      },
    )

    if (!process) resolve('started')
  })

const ask = (projectPath: string | null) => ({ prompt: 'p', projectPath }) as AskOnce

describe('затвор исполнителя', () => {
  it('Kimi и открытые модели отказывают словами, процесса и вопроса нет', async () => {
    for (const id of ['kimi', 'opencode'] as const) {
      const { gate, calls } = providerOf(id)

      expect(await spawnIn(gate, '/only')).toMatch(/does not work in a project/)
      // Очередь в своём worktree: настройка исходного проекта.
      expect(await spawnIn(gate, '/only', '/copy')).toMatch(/does not work in a project/)
      expect(await gate.askOnce(ask('/only'))).toEqual({
        error: expect.stringMatching(/does not work/) as string,
      })
      expect(await gate.suggestTitle('work', '/only')).toBeNull()
      expect(await gate.draft('/only', 'd', 'work', 'project')).toMatchObject({ ok: false })
      expect(calls.spawn).not.toHaveBeenCalled()
      expect(calls.askOnce).not.toHaveBeenCalled()
      expect(calls.draft).not.toHaveBeenCalled()
    }
  })

  it('обычный проект и вопрос не от имени проекта идут как раньше', async () => {
    const { gate, calls } = providerOf('kimi')

    expect(await spawnIn(gate, '/plain')).toBe('started')
    await gate.askOnce(ask('/plain'))
    await gate.askOnce(ask(null))
    expect(calls.askOnce).toHaveBeenCalledTimes(2)
  })

  it('Claude Code и Codex проходят: личное они отрезают сами', async () => {
    expect(await spawnIn(providerOf('claude').gate, '/only')).toBe('started')
    expect(await spawnIn(providerOf('codex').gate, '/only')).toBe('started')
  })

  it('настройка не читается - отказ и Claude Code', async () => {
    expect(await spawnIn(providerOf('claude').gate, '/broken')).toMatch(/could not read/)
  })

  it('остановленному отказ уже не нужен', async () => {
    const onExit = vi.fn()
    const process = providerOf('kimi').gate.spawn(
      SPEC,
      { cwd: '/only', projectPath: '/only' },
      { onMessage: () => undefined, onControlRequest: () => undefined, onExit },
    )

    await process?.stop()
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(onExit).not.toHaveBeenCalled()
  })
})
