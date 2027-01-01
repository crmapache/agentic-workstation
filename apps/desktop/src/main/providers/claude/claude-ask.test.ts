import { existsSync } from 'node:fs'
import { rm, mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { ClaudeService } from '../../claude/claude-service'
import { askStructured } from '../../claude/structured-ask'
import type { GatewayLaunch } from '../../connectors/gateway/launches'
import { claudeAskOnce } from './claude-ask'

vi.mock('../../claude/structured-ask', () => ({ askStructured: vi.fn() }))

const CLI = { binary: 'claude', env: {}, features: { manualMode: true } }
const claude = (found = true) =>
  ({
    cli: { onAccount: () => Promise.resolve(found ? CLI : null) },
    connectors: { configFor: () => Promise.resolve(null) },
  }) as unknown as ClaudeService

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'claude-ask-'))
  vi.mocked(askStructured).mockReset()
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('разовый вопрос Claude Code', () => {
  it('нет Claude Code - отказ с признаком missing, CLI не спрашивается', async () => {
    const answer = await claudeAskOnce(claude(false))({
      prompt: 'p',
      schema: {},
      model: '',
      effort: '',
      cwd: dir,
      projectPath: null,
      timeoutMs: 1000,
    })

    expect(answer).toMatchObject({ missing: true })
    expect(askStructured).not.toHaveBeenCalled()
  })

  it('ответ - с ценой, веб - WebFetch и WebSearch, пустые модель и усилие не передаются', async () => {
    vi.mocked(askStructured).mockResolvedValue({ output: { ok: true }, costUsd: 0.02 })

    const answer = await claudeAskOnce(claude())({
      prompt: 'p',
      schema: { type: 'object' },
      model: '',
      effort: '',
      cwd: dir,
      projectPath: null,
      timeoutMs: 1000,
      tools: { web: true, mcp: null },
    })
    const request = vi.mocked(askStructured).mock.calls[0]?.[1]

    expect(answer).toEqual({ text: '{"ok":true}', output: { ok: true }, costUsd: 0.02 })
    expect(request?.tools).toEqual(['WebFetch', 'WebSearch'])
    expect(request).not.toHaveProperty('model')
    expect(request).not.toHaveProperty('mcpConfig')
  })

  it('ключ допуска - файлом конфига на время вопроса: инструменты допуска, после - файла нет', async () => {
    let config = ''

    vi.mocked(askStructured).mockImplementation(async (_cli, request) => {
      config = request.mcpConfig ?? ''

      expect(JSON.parse(await readFile(config, 'utf8'))).toMatchObject({
        mcpServers: { 'browser-a': { headers: { Authorization: 'Bearer token-1' } } },
      })

      return { failure: 'failed', detail: 'page refused', costUsd: 0.01 }
    })

    const gateway = {
      servers: [{ name: 'browser-a', url: 'http://127.0.0.1:1/mcp/browser-a' }],
      token: 'token-1',
      allowed: ['mcp__browser-a__snapshot'],
    } as unknown as GatewayLaunch
    const answer = await claudeAskOnce(claude())({
      prompt: 'p',
      schema: {},
      model: 'sonnet',
      effort: 'low',
      cwd: dir,
      projectPath: null,
      timeoutMs: 1000,
      gateway,
    })

    expect(answer).toEqual({ error: 'page refused', costUsd: 0.01 })
    expect(vi.mocked(askStructured).mock.calls[0]?.[1].mcpTools).toEqual([
      'mcp__browser-a__snapshot',
    ])
    expect(existsSync(config)).toBe(false)
  })
})
