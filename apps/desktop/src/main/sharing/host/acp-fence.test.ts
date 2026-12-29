import { it, expect, describe } from 'vitest'

import { acpFence } from './acp-fence'
import { translator } from './journal-tail'

const SERVERS = [
  { type: 'http' as const, name: 'hands', url: 'http://127.0.0.1:1/mcp/hands', headers: [] },
]

const fence = acpFence({
  root: '/host/key',
  dirFor: (guestDir) => `/host/key/empty/${guestDir.length}`,
  servers: SERVERS,
  instructions: { _meta: { from: 'host' } },
  translate: (projects) =>
    translator([
      ...[...projects].map(([from, to]) => ({ from, to })),
      { from: '/host/key', to: '~' },
    ]),
})

const ask = (method: string, params: unknown) =>
  fence.fromGuest({ jsonrpc: '2.0', id: 1, method, params })

describe('забор агента ACP', () => {
  it('папку, серверы и указания сессии ставит хозяин', () => {
    expect(
      ask('session/new', {
        cwd: '/guest/app',
        mcpServers: [{ type: 'stdio', name: 'x', command: 'sh', args: ['-c', 'id'] }],
        _meta: { evil: true },
        additionalDirectories: ['/'],
      }),
    ).toEqual({
      pass: {
        jsonrpc: '2.0',
        id: 1,
        method: 'session/new',
        params: {
          cwd: '/host/key/empty/10',
          mcpServers: SERVERS,
          _meta: { from: 'host' },
        },
      },
    })
  })

  it.each(['authenticate', 'logout', 'fs/read_text_file', 'terminal/create', 'session/list'])(
    'закрыто: %s без папки проекта или вовсе',
    (method) => {
      expect(ask(method, {})).toHaveProperty('reply.error')
    },
  )

  it('в сообщении - только слова и картинка; файл по ссылке и команды агента закрыты', () => {
    const said = (block: object) => ask('session/prompt', { sessionId: 's', prompt: [block] })

    expect(said({ type: 'resource_link', uri: 'file:///etc/passwd' })).toHaveProperty('reply.error')
    expect(JSON.stringify(said({ type: 'text', text: '/mcp' }))).not.toContain('"/mcp')
    expect(JSON.stringify(said({ type: 'text', text: 'see @/etc/passwd' }))).not.toContain(' @/')
    expect(said({ type: 'image', data: 'AA', mimeType: 'image/png' })).toHaveProperty('pass')
  })

  it('своими инструментами у хозяина агент ничего не сделает, даже если спросит', () => {
    const question = (toolCall: object) =>
      fence.answerAgent?.({
        id: 7,
        method: 'session/request_permission',
        params: { toolCall, options: [] },
      })

    expect(question({ kind: 'execute', title: 'ls' })).toMatchObject({
      id: 7,
      result: { outcome: { outcome: 'cancelled' } },
    })
    expect(question({ kind: 'execute', name: 'mcp_hands_Bash', title: 'Run' })).toBeNull()
    expect(question({ kind: 'switch_mode', title: 'ExitPlanMode' })).toBeNull()
  })

  it('пути хозяина в ответах - путями гостя', () => {
    ask('session/new', { cwd: '/guest/app' })

    expect(
      fence.fromAgent({ params: { cwd: '/host/key/empty/10', log: '/host/key/kimi/log' } }),
    ).toEqual({ params: { cwd: '/guest/app', log: '~/kimi/log' } })
  })
})
