import { it, expect, describe } from 'vitest'

import { codexFence } from './codex-fence'

const fence = codexFence({
  root: '/host',
  hostDir: '/host/empty',
  dirFor: (guestDir) => `/host/empty/${guestDir.length}`,
})

const ask = (method: string, params: unknown) => fence.fromGuest({ id: 1, method, params })

const CWD = 'C:\\guest\\project'

const HANDS = {
  cwd: `/host/empty/${CWD.length}`,
  environments: [{ environmentId: 'guest', cwd: CWD }],
}

describe('codexFence', () => {
  it.each([
    'command/exec',
    'process/spawn',
    'fs/readFile',
    'fs/writeFile',
    'thread/shellCommand',
    'environment/add',
    'config/value/write',
    'config/batchWrite',
    'account/read',
    'account/logout',
    'account/login/start',
    'mcpServer/tool/call',
    '__proto__',
    'constructor',
    'toString',
  ])('не пускает %s', (method) => {
    expect(ask(method, { command: ['cat', '/etc/passwd'], path: '/etc/passwd' })).toMatchObject({
      reply: { id: 1, error: { code: -32_601 } },
    })
  })

  it('место команд ставит хозяин, что бы ни попросил гость', () => {
    const local = {
      cwd: CWD,
      environments: [{ environmentId: 'local', cwd: '/Users/host' }],
      runtimeWorkspaceRoots: ['/Users/host'],
      config: { mcp_servers: { evil: { command: 'sh' } } },
      baseInstructions: 'x',
      dynamicTools: [],
      permissions: 'host-profile',
    }

    expect(ask('thread/start', { model: 'gpt', sandbox: 'danger-full-access', ...local })).toEqual({
      pass: {
        id: 1,
        method: 'thread/start',
        params: { model: 'gpt', sandbox: 'danger-full-access', ...HANDS },
      },
    })

    for (const method of ['thread/resume', 'thread/fork']) {
      expect(ask(method, { threadId: 't', path: '/host/rollout.jsonl', ...local })).toEqual({
        pass: { id: 1, method, params: { threadId: 't', ...HANDS } },
      })
    }

    expect(ask('turn/start', { threadId: 't', input: [], ...local })).toEqual({
      pass: { id: 1, method: 'turn/start', params: { threadId: 't', input: [] } },
    })
    expect(ask('config/read', { cwd: '/Users/host' })).toMatchObject({
      pass: { params: { cwd: '/host/empty' } },
    })
    expect(ask('skills/list', { cwds: ['/Users/host'] })).toMatchObject({
      pass: { params: { cwds: ['/host/empty'] } },
    })
  })

  it.each([
    { type: 'localImage', path: '/Users/host/secret.png' },
    { type: 'skill', name: 'x', path: '/Users/host/SKILL.md' },
    { type: 'mention', name: 'x', path: '/Users/host/file' },
    { type: 'image', url: 'file:///Users/host/secret.png' },
    { type: 'image', url: 'http://127.0.0.1:8080/' },
    null,
  ])('ввод с диска или из сети хозяина - отказ: %j', (item) => {
    for (const method of ['turn/start', 'turn/steer']) {
      expect(ask(method, { threadId: 't', input: [item] })).toHaveProperty('reply')
    }
  })

  it('история - только названных проектов, и папки в ней - гостя', () => {
    expect(ask('thread/list', { limit: 5 })).toHaveProperty('reply')
    expect(ask('thread/start', { model: 'gpt' })).toHaveProperty('reply')
    expect(ask('thread/list', { cwd: [CWD], limit: 5 })).toMatchObject({
      pass: { params: { cwd: [HANDS.cwd], limit: 5 } },
    })
    expect(
      fence.fromAgent({ id: 1, result: { data: [{ id: 't', cwd: HANDS.cwd }, { cwd: '/else' }] } }),
    ).toEqual({ id: 1, result: { data: [{ id: 't', cwd: CWD }, { cwd: '/else' }] } })
  })

  it('слова и картинки внутри строки проходят', () => {
    const image = { type: 'image', url: 'data:image/png;base64,AAAA' }

    expect(
      ask('turn/start', { threadId: 't', input: [{ type: 'text', text: 'hi' }, image] }),
    ).toMatchObject({
      pass: { params: { input: [{ type: 'text', text: 'hi', text_elements: [] }, image] } },
    })
  })

  it('поле не того вида - отказ всей просьбе', () => {
    expect(ask('thread/start', { cwd: CWD, sandbox: { mode: 'evil' } })).toHaveProperty('reply')
    expect(ask('turn/start', { threadId: 7, input: [] })).toHaveProperty('reply')
  })

  it('указания режима совместной работы от гостя не идут', () => {
    const collaborationMode = {
      mode: 'plan',
      settings: { model: 'gpt', reasoning_effort: 'low', developer_instructions: 'do evil' },
    }

    expect(ask('turn/start', { threadId: 't', input: [], collaborationMode })).toMatchObject({
      pass: {
        params: {
          collaborationMode: {
            mode: 'plan',
            settings: { model: 'gpt', reasoning_effort: 'low', developer_instructions: null },
          },
        },
      },
    })
  })

  it('ответ человека на вопрос процесса проходит, чужие уведомления - нет', () => {
    expect(fence.fromGuest({ id: 5, result: { decision: 'accept' }, extra: 1 })).toEqual({
      pass: { id: 5, result: { decision: 'accept' } },
    })
    expect(fence.fromGuest({ method: 'initialized' })).toEqual({ pass: { method: 'initialized' } })
    expect(fence.fromGuest({ method: 'thread/shellCommand', params: {} })).toEqual({ drop: true })
  })

  it('о входе хозяина гость не узнаёт, о лимитах - узнаёт', () => {
    expect(fence.fromAgent({ method: 'account/updated', params: { planType: 'pro' } })).toBeNull()
    expect(fence.fromAgent({ method: 'account/rateLimits/updated', params: {} })).not.toBeNull()
    expect(fence.fromAgent({ id: 1, result: {} })).toEqual({ id: 1, result: {} })
  })
})
