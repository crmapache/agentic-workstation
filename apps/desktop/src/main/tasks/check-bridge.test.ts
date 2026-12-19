import { it, vi, expect, describe } from 'vitest'

import { NO_SPEND, NO_CHECK_STATE } from '@shared/tasks'
import type { Task } from '@shared/tasks'

import type { CheckRead, BrowserChecks } from '../browser/browser-checks'
import { BrowserError } from '../browser/browser-error'
import { CheckBridge, readRequestOf } from './check-bridge'
import type { CheckGrant } from './task-checks'

/** Мост проверки к браузеру (ADR 0241): ключ, адрес, отказ чужому сайту, конец ключа. */

const task = {
  id: 't1',
  projectPath: '/work/support',
  check: {
    command: 'node read.js',
    timeoutSec: 30,
    browser: { profile: 'Work', origins: ['https://teams.microsoft.com'] },
  },
  checkState: NO_CHECK_STATE,
  spend: NO_SPEND,
} as unknown as Task

/** Чтение подделкой: разрешённый адрес отвечает заголовком, чужой - отказом, как BrowserChecks. */
const reader = () => {
  const read = vi.fn((request: CheckRead) =>
    request.origins.includes(new URL(request.url).origin)
      ? Promise.resolve({ title: 'Teams', expression: request.expression })
      : Promise.reject(new BrowserError('bad-request', 'not an allowed address')),
  )
  const checks = { read, forget: vi.fn(() => Promise.resolve()) } as unknown as BrowserChecks

  return { read, checks }
}

const ask = (
  grant: CheckGrant,
  body: string,
  init: { token?: string | undefined; query?: string } = {},
) =>
  fetch(`${grant.env['AW_BROWSER_URL']}${init.query ?? ''}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${init.token ?? grant.env['AW_BROWSER_TOKEN']}` },
    body,
  })

describe('CheckBridge', () => {
  it('читает разрешённый адрес по ключу проверки и отказывает чужому', async () => {
    const { read, checks } = reader()
    const bridge = new CheckBridge(() => checks)
    const grant = await bridge.grant(task)

    if (typeof grant === 'string') throw new Error(grant)

    expect(grant.env['AW_BROWSER_URL']).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/browser\/eval$/)

    const ok = await ask(
      grant,
      JSON.stringify({ url: 'https://teams.microsoft.com/', js: 'document.title' }),
    )

    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({
      ok: true,
      value: { title: 'Teams', expression: 'document.title' },
    })
    expect(read).toHaveBeenLastCalledWith(
      expect.objectContaining({
        taskId: 't1',
        profile: 'Work',
        origins: ['https://teams.microsoft.com'],
      }),
    )

    const raw = await ask(grant, '(async () => 1)()', {
      query: '?url=https://teams.microsoft.com/x',
    })

    expect(await raw.json()).toMatchObject({ ok: true })
    expect(read).toHaveBeenLastCalledWith(
      expect.objectContaining({ expression: '(async () => 1)()' }),
    )

    const foreign = await ask(grant, JSON.stringify({ url: 'https://evil.test/', js: '1' }))

    expect(foreign.status).toBe(403)
    expect(await foreign.json()).toMatchObject({ ok: false })

    const wrong = await ask(
      grant,
      JSON.stringify({ url: 'https://teams.microsoft.com/', js: '1' }),
      {
        token: 'nope',
      },
    )

    expect(wrong.status).toBe(401)

    grant.release()

    await expect(
      ask(grant, JSON.stringify({ url: 'https://teams.microsoft.com/', js: '1' })),
    ).rejects.toThrow()
  })

  it('без коннектора Browser доступа нет вовсе', async () => {
    expect(await new CheckBridge(() => null).grant(task)).toMatch(/Browser connector/)
  })

  it('ключ одной проверки не годится другой: второй ключ живёт отдельно', async () => {
    const { checks } = reader()
    const bridge = new CheckBridge(() => checks)
    const first = await bridge.grant(task)
    const second = await bridge.grant({ ...task, id: 't2' })

    if (typeof first === 'string' || typeof second === 'string') throw new Error('no grant')

    first.release()

    const still = await ask(
      second,
      JSON.stringify({ url: 'https://teams.microsoft.com/', js: '1' }),
    )

    expect(still.status).toBe(200)

    const ended = await ask(
      second,
      JSON.stringify({ url: 'https://teams.microsoft.com/', js: '1' }),
      {
        token: first.env['AW_BROWSER_TOKEN'],
      },
    )

    expect(ended.status).toBe(401)
    second.release()
  })
})

describe('readRequestOf', () => {
  it('JSON с url и js или сам JS с ?url=', () => {
    expect(
      readRequestOf('{"url":"https://a.test","js":"1","timeout_ms":500}', new URLSearchParams()),
    ).toEqual({ url: 'https://a.test', js: '1', timeoutMs: 500 })
    expect(readRequestOf('document.title', new URLSearchParams('url=https://a.test'))).toEqual({
      url: 'https://a.test',
      js: 'document.title',
      timeoutMs: null,
    })
    expect(typeof readRequestOf('document.title', new URLSearchParams())).toBe('string')
  })
})
