import { it, vi, expect, describe } from 'vitest'

import type { Conversation } from '@shared/conversation'

import { freshConversation } from '../panel/panel-state'
import { HarnessRefusal } from '../../project-harness/harness-refusal'
import type { AgentHost, AgentShells, AgentSession } from './agent-parts'
import { ConversationRuntime } from './conversation-runtime'

/** Запуск разговора в проекте «только проектный харнес» (ADR 0319): отказ и строка о смене. */

const runtimeWith = (options: {
  open?: () => Promise<AgentSession | null>
  isIsolated?: boolean
  admit?: () => void
  items?: unknown[]
  meta?: Partial<Conversation>
}) => {
  const items = options.items ?? []
  const addNotice = vi.fn()
  const open = vi.fn(
    options.open ??
      (() => Promise.resolve({ isAlive: true, isStopping: false } as unknown as AgentSession)),
  )
  const runShell = vi.fn<AgentShells['run']>()
  const host = {
    driver: {
      attach: () => ({
        feed: {
          builder: { items, addNotice },
          ensureLoaded: () => Promise.resolve(),
          flush: () => undefined,
        },
        shells: { run: runShell },
      }),
      open,
      setOptions: () => undefined,
    },
    onChange: () => undefined,
    accountId: () => '',
    harness: {
      isIsolated: () => options.isIsolated ?? true,
      env: (path: string) => ({ AW_HARNESS_APPROVED_SHA256: `hash of ${path}` }),
      admit: options.admit ?? (() => undefined),
    },
  } as unknown as AgentHost
  const runtime = new ConversationRuntime(
    freshConversation({
      id: 'c',
      projectPath: '/p',
      sessionId: 's',
      title: '',
      model: null,
      effort: null,
      permissionMode: 'default',
      queue: [],
      fork: null,
      updatedAt: 0,
      ...options.meta,
    }),
    host,
  )

  return { runtime, open, addNotice, runShell }
}

describe('запуск без личного слоя', () => {
  it('команда «!» получает отпечаток HARNESS.md своего проекта', () => {
    const { runtime, runShell } = runtimeWith({})

    void runtime.runShell('npm test')

    const [command, cwd, env] = runShell.mock.calls[0] ?? []

    expect([command, cwd]).toEqual(['npm test', '/p'])
    expect(env?.('/p')).toEqual({ AW_HARNESS_APPROVED_SHA256: 'hash of /p' })
  })

  it('отрезать не вышло - разговор стоит с причиной и словами сбоя', async () => {
    const { runtime } = runtimeWith({
      open: () => Promise.reject(new HarnessRefusal('settings', 'disk is full')),
    })

    expect(await runtime.prepareSession()).toBeNull()
    expect(runtime.meta).toMatchObject({
      error: 'harness-refused',
      refusal: { code: 'settings', detail: 'disk is full' },
    })
  })

  it('провайдеру здесь нельзя - драйвер не зовут вовсе', async () => {
    const { runtime, open } = runtimeWith({
      admit: () => {
        throw new HarnessRefusal('provider')
      },
    })

    await runtime.prepareSession()
    expect(open).not.toHaveBeenCalled()
    expect(runtime.meta.refusal?.code).toBe('provider')
  })

  it('разговор с прошлым говорит о смене строкой, и один раз', async () => {
    const { runtime, addNotice } = runtimeWith({ items: [{}] })

    await runtime.prepareSession()
    expect(addNotice).toHaveBeenCalledExactlyOnceWith('harness-changed', 'project')
    expect(runtime.meta.harnessOnly).toBe(true)
  })

  it('настройку сняли - строка об этом; тот же харнес и новый разговор - без строки', async () => {
    const back = runtimeWith({ isIsolated: false, items: [{}], meta: { harnessOnly: true } })
    const same = runtimeWith({ items: [{}], meta: { harnessOnly: true } })
    const fresh = runtimeWith({})
    const ordinary = runtimeWith({ isIsolated: false, items: [{}] })

    for (const { runtime } of [back, same, fresh, ordinary]) await runtime.prepareSession()

    expect(back.addNotice).toHaveBeenCalledExactlyOnceWith('harness-changed', 'full')
    expect(same.addNotice).not.toHaveBeenCalled()
    expect(fresh.addNotice).not.toHaveBeenCalled()
    expect(fresh.runtime.meta.harnessOnly).toBe(true)
    expect(ordinary.addNotice).not.toHaveBeenCalled()
  })
})
