import { rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { FoundItem, ScanContext } from '../../scan/found-item'
import { CODEX_SOURCE } from './codex-source'

let root = ''
let home = ''
let codexHome = ''

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'codex-harness-'))
  home = join(root, 'home')
  codexHome = join(home, '.codex')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const put = async (path: string, text: string): Promise<void> => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
}

const contextOf = (projectPath: string | null): ScanContext => ({
  home,
  claudeHome: join(home, '.claude'),
  codexHome,
  dataDir: join(root, 'data'),
  only: false,
  projectPath,
  connectors: [],
  projectFiles: () => Promise.resolve([]),
})

const scan = (projectPath: string | null = null): Promise<FoundItem[]> =>
  CODEX_SOURCE.scan(contextOf(projectPath))

const named = (items: readonly FoundItem[], name: string): FoundItem => {
  const item = items.find((one) => one.name === name)

  if (!item) throw new Error(`нет элемента ${name}: ${items.map((one) => one.name).join(', ')}`)

  return item
}

const skill = (name: string, description = `${name} skill`): string =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\nBody of ${name}.\n`

const trustToml = (path: string, level = 'trusted'): string =>
  `[projects."${path}"]\ntrust_level = "${level}"\n`

describe('инструкции Codex', () => {
  it('личный файл - override с текстом, пустой override уступает AGENTS.md', async () => {
    await put(join(codexHome, 'AGENTS.md'), '# Main\n\nMain rules.\n')
    await put(join(codexHome, 'AGENTS.override.md'), 'Override rules.\n')

    const withOverride = await scan()

    expect(
      withOverride.filter((item) => item.kind === 'instructions' && item.level === 'user'),
    ).toEqual([
      expect.objectContaining({ name: '~/.codex/AGENTS.override.md', trigger: { type: 'always' } }),
    ])

    await put(join(codexHome, 'AGENTS.override.md'), '  \n')

    const fallback = await scan()

    expect(named(fallback, '~/.codex/AGENTS.md').file).toBe(join(codexHome, 'AGENTS.md'))
    expect(fallback.some((item) => item.name.includes('override'))).toBe(false)
  })

  it('от корня git до проекта по файлу на папку: override, AGENTS.md, запасные имена', async () => {
    const repo = join(root, 'repo')
    const project = join(repo, 'apps', 'web')

    await mkdir(join(repo, '.git'), { recursive: true })
    await put(join(codexHome, 'config.toml'), 'project_doc_fallback_filenames = ["NOTES.md"]\n')
    await put(join(repo, 'AGENTS.md'), 'Repo rules.\n')
    await put(join(repo, 'AGENTS.override.md'), 'Repo override.\n')
    await put(join(repo, 'apps', 'NOTES.md'), 'Apps notes.\n')
    await put(join(project, 'AGENTS.md'), 'Web rules.\n')
    await put(join(project, 'src', 'AGENTS.md'), 'Deeper - not read.\n')

    const items = (await scan(project)).filter(
      (item) => item.kind === 'instructions' && item.level === 'project',
    )

    expect(items.map((item) => item.file)).toEqual([
      join(repo, 'AGENTS.override.md'),
      join(repo, 'apps', 'NOTES.md'),
      join(project, 'AGENTS.md'),
    ])
    expect(items.at(-1)?.name).toBe('AGENTS.md')
  })

  it('проектные файлы длиннее project_doc_max_bytes - замечание «длиннее предела»', async () => {
    const project = join(root, 'project')

    await mkdir(join(project, '.git'), { recursive: true })
    await put(join(codexHome, 'config.toml'), 'project_doc_max_bytes = 64\n')
    await put(join(codexHome, 'AGENTS.md'), 'Global text is not counted.\n'.repeat(10))
    await put(join(project, 'AGENTS.md'), 'x'.repeat(100))

    const items = await scan(project)

    expect(named(items, 'AGENTS.md').notes).toEqual([{ type: 'over-limit', limit: 64 }])
    expect(named(items, '~/.codex/AGENTS.md').notes).toEqual([])
  })
})

describe('скиллы Codex', () => {
  it('все папки скиллов со своими уровнями, одноимённые не сливаются', async () => {
    const repo = join(root, 'repo')
    const project = join(repo, 'pkg')

    await mkdir(join(repo, '.git'), { recursive: true })
    await put(join(codexHome, 'config.toml'), trustToml(project))
    await put(join(codexHome, 'skills', 'legacy', 'SKILL.md'), skill('legacy'))
    await put(join(codexHome, 'skills', '.system', 'imagegen', 'SKILL.md'), skill('imagegen'))
    await put(join(home, '.agents', 'skills', 'shared', 'SKILL.md'), skill('shared'))
    await put(join(project, '.codex', 'skills', 'own', 'SKILL.md'), skill('own'))
    await put(join(project, '.agents', 'skills', 'shared', 'SKILL.md'), skill('shared'))
    await put(join(repo, '.agents', 'skills', 'parent', 'SKILL.md'), skill('parent'))

    const skills = (await scan(project)).filter((item) => item.kind === 'skill')
    const levels = skills.map((item) => [item.name, item.level, item.group])

    expect(levels).toEqual(
      expect.arrayContaining([
        ['legacy', 'user', '~/.codex/skills'],
        ['imagegen', 'builtin', '~/.codex/skills/.system'],
        ['shared', 'user', '~/.agents/skills'],
        ['own', 'project', '.codex/skills'],
        ['shared', 'project', '.agents/skills'],
        ['parent', 'project', join(repo, '.agents', 'skills')],
      ]),
    )
    expect(skills).toHaveLength(6)
    expect(named(skills, 'own').trigger).toEqual({ type: 'invoke', command: '/own', model: true })
    expect(CODEX_SOURCE.rank).toBeUndefined()
  })

  it('[[skills.config]] выключает по пути и по имени, решает последняя запись', async () => {
    const a = join(codexHome, 'skills', 'a', 'SKILL.md')

    await put(a, skill('a'))
    await put(join(codexHome, 'skills', 'b', 'SKILL.md'), skill('b'))
    await put(join(codexHome, 'skills', 'c', 'SKILL.md'), skill('c'))
    await put(join(codexHome, 'skills', '.system', 'sys', 'SKILL.md'), skill('sys'))
    await put(
      join(codexHome, 'config.toml'),
      [
        `[[skills.config]]\npath = "${a}"\nenabled = false`,
        '[[skills.config]]\nname = "b"\nenabled = false',
        '[[skills.config]]\nname = "c"\nenabled = false',
        '[[skills.config]]\nname = "c"\nenabled = true',
        '[skills.bundled]\nenabled = false',
      ].join('\n\n'),
    )

    const items = await scan()

    expect(named(items, 'a').inactive).toEqual({ reason: 'disabled' })
    expect(named(items, 'b').inactive).toEqual({ reason: 'disabled' })
    expect(named(items, 'c').inactive).toBeNull()
    expect(named(items, 'sys').inactive).toEqual({ reason: 'disabled' })
  })

  it('allow_implicit_invocation: false - модель сама не берёт, в контексте не весит', async () => {
    const dir = join(codexHome, 'skills', 'review')

    await put(join(dir, 'SKILL.md'), skill('review'))
    await put(join(dir, 'agents', 'openai.yaml'), 'policy:\n  allow_implicit_invocation: false\n')
    await put(join(codexHome, 'skills', 'bare', 'SKILL.md'), '# Bare\n\nNo frontmatter.\n')

    const items = await scan()

    expect(named(items, 'review')).toMatchObject({
      trigger: { type: 'invoke', command: '/review', model: false },
      startTokens: 0,
    })
    expect(named(items, 'bare').notes).toEqual([{ type: 'no-description' }])
  })
})

describe('хуки Codex', () => {
  const HOOKS = JSON.stringify({
    hooks: {
      PreToolUse: [
        {
          matcher: 'Bash',
          hooks: [
            { type: 'command', command: 'echo trusted' },
            { type: 'command', command: 'echo off' },
          ],
        },
      ],
      SessionStart: [{ hooks: [{ type: 'command', command: 'echo new' }] }],
    },
  })

  it('состояние в config.toml: выключен, не проверен человеком, работает', async () => {
    const file = join(codexHome, 'hooks.json')

    await put(file, HOOKS)
    await put(
      join(codexHome, 'config.toml'),
      [
        `[hooks.state."${file}:pre_tool_use:0:0"]\ntrusted_hash = "sha256:abc"`,
        `[hooks.state."${file}:pre_tool_use:0:1"]\ntrusted_hash = "sha256:def"\nenabled = false`,
      ].join('\n\n'),
    )

    const hooks = (await scan()).filter((item) => item.kind === 'hook')

    expect(named(hooks, 'echo trusted')).toMatchObject({
      level: 'user',
      group: '~/.codex/hooks.json',
      trigger: { type: 'event', event: 'PreToolUse', matcher: 'Bash' },
      inactive: null,
    })
    expect(named(hooks, 'echo off').inactive).toEqual({ reason: 'disabled' })
    expect(named(hooks, 'echo new').inactive).toEqual({ reason: 'untrusted' })
  })

  it('[features] hooks = false гасит все хуки', async () => {
    const file = join(codexHome, 'hooks.json')

    await put(file, HOOKS)
    await put(
      join(codexHome, 'config.toml'),
      `[features]\nhooks = false\n\n[hooks.state."${file}:pre_tool_use:0:0"]\ntrusted_hash = "x"\n`,
    )

    const hooks = (await scan()).filter((item) => item.kind === 'hook')

    expect(hooks).toHaveLength(3)
    expect(hooks.every((item) => item.inactive?.reason === 'disabled')).toBe(true)
  })
})

describe('доверие проекту', () => {
  const fillProject = async (project: string): Promise<void> => {
    await put(
      join(project, '.codex', 'hooks.json'),
      JSON.stringify({ hooks: { Stop: [{ hooks: [{ command: 'echo stop' }] }] } }),
    )
    await put(
      join(project, '.codex', 'rules', 'git.rules'),
      'prefix_rule(pattern=["git", "push"], decision="forbidden")\n',
    )
    await put(
      join(project, '.codex', 'agents', 'helper.toml'),
      'name = "helper"\ndescription = "Helps"\ndeveloper_instructions = "Help."\n',
    )
    await put(join(project, '.codex', 'skills', 'own', 'SKILL.md'), skill('own'))
    await put(join(project, '.agents', 'skills', 'open', 'SKILL.md'), skill('open'))
    await put(join(project, '.codex', 'config.toml'), '[mcp_servers.docs]\ncommand = "docs-mcp"\n')
  }

  const gated = ['echo stop', 'git.rules', 'helper', 'own', 'docs']

  it('без записи о доверии всё из .codex/ - «не доверяет», .agents/skills работает', async () => {
    const project = join(root, 'project')

    await fillProject(project)

    const items = await scan(project)

    for (const name of gated) expect(named(items, name).inactive).toEqual({ reason: 'untrusted' })
    expect(named(items, 'open').inactive).toBeNull()
    expect(named(items, 'git.rules')).toMatchObject({
      kind: 'permissions',
      trigger: { type: 'settings' },
      rawDescription: 'forbidden git push',
    })
  })

  it('доверие корня git переходит на папку внутри и на worktree', async () => {
    const repo = join(root, 'repo')
    const inner = join(repo, 'pkg')
    const worktree = join(root, 'wt')

    await mkdir(join(repo, '.git', 'worktrees', 'wt'), { recursive: true })
    await put(join(worktree, '.git'), `gitdir: ${join(repo, '.git', 'worktrees', 'wt')}\n`)
    await put(join(codexHome, 'config.toml'), trustToml(repo))

    for (const project of [inner, worktree]) {
      await fillProject(project)

      const items = await scan(project)

      expect(named(items, 'own').inactive).toBeNull()
      // Проверку человеком у проектного хука доверие проекту не заменяет.
      expect(named(items, 'echo stop').inactive).toEqual({ reason: 'untrusted' })
      expect(named(items, 'docs').inactive).toBeNull()
    }
  })

  it('своя запись «untrusted» главнее доверия корня', async () => {
    const repo = join(root, 'repo')
    const inner = join(repo, 'pkg')

    await mkdir(join(repo, '.git'), { recursive: true })
    await fillProject(inner)
    await put(
      join(codexHome, 'config.toml'),
      `${trustToml(repo)}\n${trustToml(inner, 'untrusted')}`,
    )

    expect(named(await scan(inner), 'own').inactive).toEqual({ reason: 'untrusted' })
  })
})

describe('MCP, агенты, промпты и плагины', () => {
  it('серверы человека - «IDE отдаёт свои коннекторы», ключи в текст не попадают', async () => {
    await put(
      join(codexHome, 'config.toml'),
      '[mcp_servers.notion]\ncommand = "npx"\nargs = ["notion-mcp"]\n\n[mcp_servers.notion.env]\nNOTION_TOKEN = "secret-123"\n',
    )

    const server = named(await scan(), 'notion')

    expect(server).toMatchObject({ kind: 'mcp', level: 'user', inactive: { reason: 'ide-mcp' } })
    expect(server.content).not.toContain('secret-123')
  })

  it('агенты из файлов и из [agents.<имя>], файл без обязательных полей - замечание', async () => {
    await put(
      join(codexHome, 'agents', 'reviewer.toml'),
      'name = "reviewer"\ndescription = "Reviews diffs"\ndeveloper_instructions = "Review."\n',
    )
    await put(join(codexHome, 'agents', 'broken.toml'), 'name = "broken"\n')
    await put(join(codexHome, 'roles', 'planner.toml'), 'description = "Plans work"\n')
    await put(
      join(codexHome, 'config.toml'),
      '[agents]\nmax_threads = 4\n\n[agents.planner]\nconfig_file = "roles/planner.toml"\n',
    )

    const items = await scan()

    expect(named(items, 'reviewer')).toMatchObject({
      kind: 'agent',
      level: 'user',
      slot: 'agent:reviewer',
      trigger: { type: 'invoke', command: null, model: true },
      notes: [],
    })
    expect(named(items, 'broken').notes).toEqual([
      { type: 'ignored', field: 'description' },
      { type: 'ignored', field: 'developer_instructions' },
    ])
    expect(named(items, 'planner')).toMatchObject({
      rawDescription: 'Plans work',
      file: join(codexHome, 'roles', 'planner.toml'),
    })
    expect(items.some((item) => item.name === 'max_threads')).toBe(false)
  })

  it('промпты - команды /prompts:<имя>, в IDE не работают', async () => {
    await put(
      join(codexHome, 'prompts', 'draft.md'),
      '---\ndescription: Draft a PR\n---\n\nDraft.\n',
    )

    expect(named(await scan(), '/prompts:draft')).toMatchObject({
      kind: 'command',
      rawDescription: 'Draft a PR',
      trigger: { type: 'invoke', command: '/prompts:draft', model: false },
      inactive: { reason: 'ide-unsupported' },
    })
  })

  it('включённый плагин - со скиллами, хуками и MCP; выключенный - только сам', async () => {
    const cache = join(codexHome, 'plugins', 'cache', 'market')
    const pdf = join(cache, 'pdf', '2.10.0')

    await put(join(cache, 'pdf', '2.9.0', '.codex-plugin', 'plugin.json'), '{"name":"pdf"}')
    await put(
      join(pdf, '.codex-plugin', 'plugin.json'),
      JSON.stringify({
        name: 'pdf',
        description: 'PDF tools',
        interface: { displayName: 'PDF' },
        skills: './skills/',
        mcpServers: './.mcp.json',
        hooks: { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo pdf' }] }] } },
      }),
    )
    await put(join(pdf, 'skills', 'pdf', 'SKILL.md'), skill('pdf'))
    await put(join(pdf, '.mcp.json'), '{"mcpServers":{"pdf-server":{"command":"pdf-mcp"}}}')
    await put(join(cache, 'slides', 'latest', '.codex-plugin', 'plugin.json'), '{"name":"slides"}')
    await put(join(cache, 'slides', 'latest', 'skills', 'deck', 'SKILL.md'), skill('deck'))
    await put(
      join(codexHome, 'config.toml'),
      '[plugins."pdf@market"]\nenabled = true\n\n[plugins."slides@market"]\nenabled = false\n\n[plugins."gone@market"]\nenabled = true\n',
    )

    const items = await scan()
    const plugin = items.filter((item) => item.level === 'plugin')

    expect(named(plugin, 'pdf@market')).toMatchObject({
      kind: 'plugin',
      group: 'PDF',
      file: join(pdf, '.codex-plugin', 'plugin.json'),
      inactive: null,
    })
    expect(named(plugin, 'pdf:pdf')).toMatchObject({
      kind: 'skill',
      trigger: { type: 'invoke', command: '/pdf:pdf', model: true },
    })
    expect(named(plugin, 'echo pdf')).toMatchObject({ kind: 'hook', inactive: null })
    expect(named(plugin, 'pdf-server').inactive).toEqual({ reason: 'ide-mcp' })
    expect(named(plugin, 'slides@market').inactive).toEqual({ reason: 'disabled' })
    expect(plugin.some((item) => item.name.includes('deck'))).toBe(false)
    expect(named(plugin, 'gone@market').notes).toEqual([
      { type: 'missing-file', path: join(cache, 'gone') },
    ])
  })
})

describe('скан целиком', () => {
  it('дом Codex и проект: все виды, уровень IDE и слежение', async () => {
    const project = join(root, 'project')

    await mkdir(join(project, '.git'), { recursive: true })
    await put(join(codexHome, 'AGENTS.md'), '# One\n\nFirst.\n\n# Two\n\nSecond.\n')
    await put(
      join(codexHome, 'config.toml'),
      `${trustToml(project)}\n[mcp_servers.x]\nurl = "https://x.test/mcp?key=1"\n`,
    )
    await put(
      join(codexHome, 'rules', 'default.rules'),
      'prefix_rule(pattern=["git", "add"], decision="allow")\n',
    )
    await put(join(codexHome, 'skills', 'one', 'SKILL.md'), skill('one'))
    await put(join(project, 'AGENTS.md'), 'Project rules.\n')

    const context = {
      ...contextOf(project),
      connectors: [
        {
          serverName: 'workstation',
          kind: 'workstation',
          description: '',
          instructions: '',
          tools: ['list_projects'],
        },
      ],
    }
    const items = await CODEX_SOURCE.scan(context)

    expect(items.every((item) => item.provider === 'codex')).toBe(true)
    expect(new Set(items.map((item) => item.kind))).toEqual(
      new Set(['instructions', 'skill', 'permissions', 'mcp']),
    )
    expect(items.filter((item) => item.group === '~/.codex/AGENTS.md')).toHaveLength(2)
    expect(named(items, 'Agentic Workstation briefing')).toMatchObject({ level: 'ide' })
    expect(named(items, 'workstation')).toMatchObject({ level: 'ide', kind: 'mcp' })
    expect(CODEX_SOURCE.watch(context)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ dir: codexHome, recursive: false }),
        { dir: join(codexHome, 'skills'), recursive: true },
        { dir: join(home, '.agents', 'skills'), recursive: true },
        { dir: join(project, '.codex'), recursive: true },
        { dir: join(project, '.agents', 'skills'), recursive: true },
      ]),
    )
  })
})
