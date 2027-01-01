import { it, vi, expect, describe } from 'vitest'

import type { ProviderId } from '@shared/providers'
import type { ServiceAi } from '@shared/service-ai'

import type { ScenarioProvider } from './scenario-provider'
import type { WorkModels } from './service-work'
import { serviceAuthorAsk, serviceGoalChecks } from './service-work'
import type { AskOnce, AskOnceResult } from './run-stream/ask-once'

/** Модели Claude Code, как у claude-work-models.ts, без службы панели. */
const CLAUDE_MODELS: WorkModels = {
  check: (model) => model || 'haiku',
  author: (model) => (!model || /haiku/i.test(model) ? 'sonnet' : model),
}
const CHOSEN: WorkModels = { check: (model) => model, author: (model) => model }

const hostWith = (setting: ServiceAi, askOnce: (ask: AskOnce) => Promise<AskOnceResult>) => ({
  setting: () => setting,
  runner: (id: ProviderId) =>
    id === setting.provider ? ({ askOnce } as unknown as ScenarioProvider) : null,
  models: {
    claude: CLAUDE_MODELS,
    codex: CHOSEN,
    opencode: CHOSEN,
    kimi: CHOSEN,
    antigravity: CHOSEN,
  },
  dataDir: '/data',
})

const INPUT = { projectPath: '/p', before: 'a', after: 'b', goal: 'g' } as never

describe('служебная работа у провайдера из Settings → AI', () => {
  it('проверки на Claude Code - на Haiku без выбора, цена идёт в бюджет', async () => {
    const askOnce = vi.fn((_ask: AskOnce) =>
      Promise.resolve({ text: '', output: { relevant: true, summary: ' new ' }, costUsd: 0.03 }),
    )
    const checks = serviceGoalChecks(hostWith({ provider: 'claude', model: '' }, askOnce), () => [
      'mcp__gmail__search',
    ])

    expect(await checks.judge(INPUT, new AbortController().signal)).toEqual({
      relevant: true,
      summary: 'new',
      costUsd: 0.03,
    })
    expect(askOnce.mock.calls[0]?.[0]).toMatchObject({ model: 'haiku', effort: 'low' })
  })

  it('взгляд - с вебом и чтением коннекторов проекта, отказ - с ценой', async () => {
    const askOnce = vi.fn((_ask: AskOnce) => Promise.resolve({ error: 'boom', costUsd: 0.01 }))
    const checks = serviceGoalChecks(
      hostWith({ provider: 'codex', model: 'gpt-x' }, askOnce),
      () => ['mcp__gmail__search'],
    )

    expect(await checks.look(INPUT, new AbortController().signal)).toEqual({
      error: 'boom',
      costUsd: 0.01,
    })
    expect(askOnce.mock.calls[0]?.[0]).toMatchObject({
      model: 'gpt-x',
      tools: { web: true, mcp: { projectPath: '/p', tools: ['mcp__gmail__search'] } },
    })
  })

  it('автор на Claude Code: пол Sonnet, нет CLI - noClaude', async () => {
    const askOnce = vi.fn((_ask: AskOnce) =>
      Promise.resolve({ error: 'Claude Code is not found.', missing: true }),
    )
    const ask = serviceAuthorAsk(hostWith({ provider: 'claude', model: 'haiku' }, askOnce))

    expect(await ask('p', {}, new AbortController().signal, '/work/app')).toEqual({
      failure: 'noClaude',
      detail: '',
    })
    expect(askOnce.mock.calls[0]?.[0]).toMatchObject({ model: 'sonnet', effort: 'medium' })
  })

  it('автор: отмена человеком - cancelled, а не timeout', async () => {
    const controller = new AbortController()
    const ask = serviceAuthorAsk(
      hostWith({ provider: 'codex', model: '' }, () => {
        controller.abort()

        return Promise.resolve({ error: 'cancelled' })
      }),
    )

    expect(await ask('p', {}, controller.signal, '/work/app')).toEqual({
      failure: 'cancelled',
      detail: '',
    })
  })
})
