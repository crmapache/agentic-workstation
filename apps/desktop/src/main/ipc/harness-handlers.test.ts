import { it, vi, expect, describe } from 'vitest'

import type { HarnessService } from '../harness/harness-service'
import type { HarnessDesk } from '../project-harness/harness-desk'
import type { WorkspaceService } from '../workspace/workspace-service'
import { createHarnessHandlers } from './harness-handlers'

/** Каналы настройки «только проектный харнес» (ADR 0319): проект открыт, нажал человек. */

const HASH = 'a'.repeat(64)

const handlersWith = (isAiActing = false) => {
  const desk = {
    set: vi.fn(() => Promise.resolve()),
    approveFile: vi.fn(() => Promise.resolve()),
    approveHooks: vi.fn(() => Promise.resolve()),
  }
  const handlers = createHarnessHandlers({
    workspace: {
      getState: () => ({ projects: [{ rootPath: '/p' }] }),
    } as unknown as WorkspaceService,
    harness: {
      change: (_project: string, change: (one: HarnessDesk) => Promise<void>) =>
        change(desk as unknown as HarnessDesk),
    } as unknown as HarnessService,
    policies: { isIsolated: () => true },
    isAiActing: () => isAiActing,
  })

  return { desk, handlers }
}

describe('каналы настройки харнеса', () => {
  it('меняют открытый проект', async () => {
    const { desk, handlers } = handlersWith()

    await handlers['harness:setProjectOnly']({ projectPath: '/p', isOn: true })
    await handlers['harness:approveFile']({ projectPath: '/p', hash: HASH })
    await handlers['harness:approveHooks']({ projectPath: '/p', hashes: [`sha256:${HASH}`] })

    expect(desk.set).toHaveBeenCalledWith('/p', true)
    expect(desk.approveFile).toHaveBeenCalledWith('/p', HASH)
    expect(desk.approveHooks).toHaveBeenCalledWith('/p', [`sha256:${HASH}`])
  })

  it('чужой путь и негодный отпечаток не проходят', () => {
    const { handlers } = handlersWith()

    expect(() => handlers['harness:setProjectOnly']({ projectPath: '/x', isOn: true })).toThrow()
    expect(() => handlers['harness:approveFile']({ projectPath: '/p', hash: 'x' })).toThrow()
  })

  it('пока мышью водит ИИ, настройку не поменять', () => {
    const { desk, handlers } = handlersWith(true)

    expect(() => handlers['harness:setProjectOnly']({ projectPath: '/p', isOn: false })).toThrow()
    expect(() => handlers['harness:approveFile']({ projectPath: '/p', hash: HASH })).toThrow()
    expect(() => handlers['harness:approveHooks']({ projectPath: '/p', hashes: [] })).toThrow()
    expect(desk.set).not.toHaveBeenCalled()
  })
})
