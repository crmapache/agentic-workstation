import { it, vi, expect, describe } from 'vitest'

import type { HarnessService } from '../harness/harness-service'
import type { HarnessDesk } from '../project-harness/harness-desk'
import type { WorkspaceService } from '../workspace/workspace-service'
import { createHarnessHandlers } from './harness-handlers'

/** Каналы настройки «только проектный харнес» (ADR 0319): проект открыт, нажал человек. */

const handlersWith = (isAiActing = false) => {
  const desk = {
    set: vi.fn(() => Promise.resolve()),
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

    expect(desk.set).toHaveBeenCalledWith('/p', true)
  })

  it('чужой путь не проходит', () => {
    const { handlers } = handlersWith()

    expect(() => handlers['harness:setProjectOnly']({ projectPath: '/x', isOn: true })).toThrow()
  })

  it('пока мышью водит ИИ, настройку не поменять', () => {
    const { desk, handlers } = handlersWith(true)

    expect(() => handlers['harness:setProjectOnly']({ projectPath: '/p', isOn: false })).toThrow()
    expect(desk.set).not.toHaveBeenCalled()
  })
})
