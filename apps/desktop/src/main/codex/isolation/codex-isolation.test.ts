import {
  rm,
  stat,
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { CleanBook } from '../../project-harness/clean-book'
import type { StoredCleanBook } from '../../project-harness/clean-book'
import { loadHarnessRuntime } from '../../project-harness/harness-runtime'
import { JsonFile } from '../../storage/json-file'
import { projectHooks, foreignSources, personalSkills } from './codex-audit'
import { CodexIsolation } from './codex-isolation'
import { codexProfile } from './codex-profile'
import { signInOf, CodexTokens } from './codex-tokens'
import { RolloutCleaner } from './rollout-clean'

/** Codex без личного слоя (ADR 0319): профиль, вход, журналы потоков и отказы. */

let dir = ''

beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'aw-codex-iso-')))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const policy = { root: '/work/app', approvedHash: 'abc', codexHooks: { 'a "b":0': 'sha256:1' } }

describe('профиль', () => {
  const profile = () =>
    codexProfile({
      policy,
      cwd: '/work/copy',
      dataDir: join(dir, 'data'),
      env: { HOME: dir, OPENAI_API_KEY: 'personal' },
    })

  it('чистая папка: общие только разговоры, входа в ней нет', async () => {
    await mkdir(join(dir, '.codex'), { recursive: true })
    await writeFile(join(dir, '.codex', 'auth.json'), '{}')
    await writeFile(join(dir, '.codex', 'AGENTS.md'), 'mine')

    const { home, env } = await profile()

    expect((await lstat(join(home, 'sessions'))).isSymbolicLink()).toBe(true)
    expect(await realpath(join(home, 'sessions'))).toBe(join(dir, '.codex', 'sessions'))

    for (const name of ['auth.json', 'AGENTS.md', 'config.toml', 'hooks.json']) {
      await expect(stat(join(home, name))).rejects.toThrow()
    }

    expect(env).toMatchObject({
      CODEX_HOME: home,
      CODEX_SQLITE_HOME: join(dir, '.codex'),
      OPENAI_API_KEY: '',
      AW_HARNESS_APPROVED_SHA256: 'abc',
    })
  })

  it('флагами - доверие проекту и копии, одобренные хуки, без приложений и плагинов', async () => {
    const { args } = await profile()

    expect(args.join(' ')).toContain('--disable apps --disable plugins --disable memories')
    expect(args).toContain('cli_auth_credentials_store="ephemeral"')
    expect(args).toContain('project_root_markers=[]')
    expect(args).toContain(
      'projects={"/work/copy"={trust_level="trusted"}, "/work/app"={trust_level="trusted"}}',
    )
    expect(args).toContain('hooks.state={"a \\"b\\":0"={trusted_hash="sha256:1"}}')
  })

  it('разом поднятые процессы готовят один профиль без сбоя', async () => {
    const homes = (await Promise.all(Array.from({ length: 12 }, profile))).map((one) => one.home)

    expect(new Set(homes).size).toBe(1)
  })

  it('профиль не собрался - отказ', async () => {
    await writeFile(join(dir, 'data'), 'не папка')

    await expect(profile()).rejects.toMatchObject({ code: 'settings' })
  })
})

describe('вход', () => {
  const token = (claims: object) =>
    `x.${Buffer.from(JSON.stringify({ 'https://api.openai.com/auth': claims })).toString('base64url')}.y`

  it('ChatGPT - токеном с его же рабочим местом, ключ - ключом', () => {
    const accessToken = token({ chatgpt_account_id: 'acc', chatgpt_plan_type: 'pro' })

    expect(signInOf({ method: 'chatgpt', token: accessToken })).toEqual({
      type: 'chatgptAuthTokens',
      accessToken,
      chatgptAccountId: 'acc',
      chatgptPlanType: 'pro',
    })
    expect(signInOf({ method: 'apikey', token: 'sk' })).toEqual({ type: 'apiKey', apiKey: 'sk' })
  })

  it.each([
    null,
    { method: null, token: null },
    { method: 'chatgpt', token: null },
    { method: 'chatgpt', token: 'not a token' },
    { method: 'agentIdentity', token: token({ chatgpt_account_id: 'acc' }) },
  ])('не вошли или вход не отдаётся - отказ: %o', (auth) => {
    expect(() => signInOf(auth)).toThrow(/sign-in/)
  })

  it('свежий токен спрашивается у каталога того же аккаунта', async () => {
    const asked: [string, boolean][] = []
    const tokens = new CodexTokens((accountId) => ({
      auth: (isRefresh) => {
        asked.push([accountId, isRefresh])

        return Promise.resolve({ method: 'apikey', token: 'sk' })
      },
    }))

    await tokens.signIn('a')
    await tokens.signIn('b', true)
    expect(asked).toEqual([
      ['a', false],
      ['b', true],
    ])
  })
})

describe('что видит Codex', () => {
  const skills = (...list: object[]) => ({ data: [{ cwd: '/w', skills: list }] })

  it('личные скиллы - уровень человека и плагины, кроме скиллов IDE', () => {
    expect(
      personalSkills(
        skills(
          { path: '/home/.agents/skills/a/SKILL.md', scope: 'user', enabled: true },
          { path: '/home/.agents/skills/off/SKILL.md', scope: 'user', enabled: false },
          { path: '/data/ide/canvas/SKILL.md', scope: 'user', enabled: true },
          { path: '/w/.agents/skills/p/SKILL.md', scope: 'repo', enabled: true },
          { path: '/profile/.system/docs/SKILL.md', scope: 'system', enabled: true },
          { path: '/plugins/x/SKILL.md', scope: 'repo', enabled: true, pluginId: 'x@y' },
        ),
        ['/data/ide'],
      ),
    ).toEqual(['/home/.agents/skills/a/SKILL.md', '/plugins/x/SKILL.md'])
  })

  it('инструкции не из проекта - чужие', () => {
    const reply = { instructionSources: ['/w/AGENTS.md', '/w-other/AGENTS.md', '/home/AGENTS.md'] }

    expect(foreignSources(reply, ['/w'])).toEqual(['/w-other/AGENTS.md', '/home/AGENTS.md'])
  })

  it('хуки проекта - с тем, одобрены ли они', () => {
    const hook = (trustStatus: string, source = 'project') => ({
      key: trustStatus,
      eventName: 'stop',
      command: 'x',
      currentHash: 'sha256:1',
      enabled: true,
      trustStatus,
      source,
    })
    const reply = {
      data: [
        { hooks: [hook('trusted'), hook('untrusted'), hook('modified'), hook('trusted', 'user')] },
      ],
    }

    expect(projectHooks(reply).map((one) => one.state)).toEqual(['approved', 'new', 'changed'])
  })
})

describe('журналы потоков', () => {
  const ID = '01a2d2b1-4caa-7a11-a925-e074bb0d6c4c'
  const BASE = '01a2d2b1-4caa-7a11-a925-e074bb0d6c4d'
  const said = (role: string, parts: [kind: string | null, text: string][]) => ({
    type: 'response_item',
    payload: {
      type: 'message',
      role,
      content: parts.map(([, text]) => ({ type: 'input_text', text })),
      ...(parts.every(([kind]) => kind) && {
        internal_chat_message_metadata_passthrough: {
          content_item_kinds: parts.map(([kind]) => kind),
        },
      }),
    },
  })
  const entries = (base: string | null = null) => [
    {
      type: 'session_meta',
      payload: { id: ID, ...(base && { history_base: { thread_id: base } }) },
    },
    said('developer', [
      ['host_skills.instructions', 'personal skills'],
      ['permissions.instructions', 'sandbox'],
    ]),
    { type: 'world_state', payload: { full: true, state: { agents_md: 'personal agents' } } },
    said('user', [
      ['agents_md.instructions', 'personal agents'],
      ['environments.environment_context', 'cwd'],
    ]),
    said('user', [['user.text', 'привет, мир']]),
    said('developer', [['kind.of.the.future', 'personal tomorrow']]),
    said('user', [[null, '# AGENTS.md instructions for /w\npersonal old']]),
    said('user', [[null, 'words without a kind']]),
    {
      type: 'compacted',
      payload: {
        message: 'summary',
        replacement_history: [
          said('developer', [['hooks.additional_context', 'personal hook']]).payload,
          said('user', [['user.text', 'kept words']]).payload,
        ],
      },
    },
  ]
  const sessions = () => join(dir, '.codex', 'sessions', '2027', '01', '01')
  const text = (base: string | null = null) =>
    `${entries(base)
      .map((entry) => JSON.stringify(entry))
      .join('\n')}\n`
  const write = async (id: string, base: string | null = null) => {
    const file = join(sessions(), `rollout-2027-01-01T00-00-00-${id}.jsonl`)

    await mkdir(sessions(), { recursive: true })
    await writeFile(file, text(base))

    return file
  }
  const cleaner = async () =>
    new RolloutCleaner(await CleanBook.load(new JsonFile<StoredCleanBook>(join(dir, 'book.json'))))

  it('указания уходят, слова остаются, а байты строк - на своих местах', async () => {
    const file = await write(ID)
    const before = await readFile(file)

    await (await cleaner()).before(join(dir, '.codex'), [ID])

    const after = await readFile(file)
    const lines = after.toString('utf8').split('\n')

    expect(after.toString('utf8')).not.toMatch(/personal/)
    expect(after.toString('utf8')).toMatch(
      /привет, мир[\s\S]*words without a kind[\s\S]*kept words/,
    )
    expect(after.toString('utf8')).toMatch(/sandbox/)
    // Форки и база истории ссылаются на смещения: длина каждой строки прежняя.
    expect(lines.map((line) => Buffer.byteLength(line))).toEqual(
      before
        .toString('utf8')
        .split('\n')
        .map((line) => Buffer.byteLength(line)),
    )
    for (const line of lines.filter(Boolean))
      expect(() => JSON.parse(line) as unknown).not.toThrow()
  })

  it('форк читает начало из журнала источника - чистится и он', async () => {
    const base = await write(BASE)

    await write(ID, BASE)
    await (await cleaner()).before(join(dir, '.codex'), [ID])

    expect(await readFile(base, 'utf8')).not.toMatch(/personal/)
  })

  it('сжатый журнал разворачивается и чистится', async () => {
    await mkdir(sessions(), { recursive: true })

    const plain = join(sessions(), `rollout-2027-01-01T00-00-00-${ID}.jsonl`)

    await writeFile(`${plain}.zst`, zstdCompressSync(Buffer.from(text())))
    await (await cleaner()).before(join(dir, '.codex'), [ID])

    expect(await readFile(plain, 'utf8')).not.toMatch(/personal/)
    await expect(stat(`${plain}.zst`)).rejects.toThrow()
  })

  it('журнал не поддался - отказ с причиной', async () => {
    const file = await write(ID)

    await chmod(file, 0o400)

    await expect((await cleaner()).before(join(dir, '.codex'), [ID])).rejects.toMatchObject({
      code: 'journal',
    })
  })
})

describe('подъём процесса', () => {
  const isolationWith = async (script: string) => {
    const binary = join(dir, 'codex')

    await writeFile(binary, `#!/bin/sh\n${script}\n`)
    await chmod(binary, 0o755)

    const runtime = await loadHarnessRuntime(join(dir, 'data'))

    await mkdir(join(dir, 'app'), { recursive: true })
    await runtime.harness.set(join(dir, 'app'), true)

    return {
      runtime,
      isolation: new CodexIsolation(runtime, {
        cli: () =>
          Promise.resolve({
            binary,
            env: { HOME: dir, PATH: process.env['PATH'] ?? '' },
            version: '0.180.0',
          }),
        tokens: new CodexTokens(() => ({
          auth: () => Promise.resolve({ method: 'apikey', token: 'sk' }),
        })),
        children: () => Promise.resolve([]),
        version: '0.0.0',
      }),
    }
  }
  const open = async (script: string) => {
    const { runtime, isolation } = await isolationWith(script)
    const own = runtime.harness.policyOf(join(dir, 'app'))

    if (!own) throw new Error('the project is not isolated')

    return isolation.open({
      policy: own,
      cwd: join(dir, 'app'),
      accountId: '',
      connectors: null,
      events: {
        onNotification: () => undefined,
        onServerRequest: () => undefined,
        onExit: () => undefined,
      },
    })
  }

  it('серверы MCP не прочитались - отказ до процесса', async () => {
    await expect(open(`touch '${dir}/started'; exit 1`)).rejects.toMatchObject({ code: 'mcp' })
  })

  it('процесс не ответил на проверку - отказ, а не запуск без неё', async () => {
    await expect(
      open('if [ "$1" = mcp ]; then echo "[]"; exit 0; fi; exit 1'),
    ).rejects.toMatchObject({ code: 'leak' })
  })
})
