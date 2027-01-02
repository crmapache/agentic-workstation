import { rm, mkdir, mkdtemp, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { ScanContext } from '../../scan/found-item'
import type { ScannedItem } from '../../scan/harness-scan'
import { scanHarness } from '../../scan/harness-scan'
import { configObjectOf } from './opencode-config'
import { OPENCODE_SOURCE } from './opencode-source'

let root = ''
let home = ''
let project = ''

const write = async (path: string, text: string) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
}

const skill = (description: string, extra = '') =>
  `---\nname: whatever\n${description ? `description: ${description}\n` : ''}${extra}---\nBody\n`

const contextOf = (files: readonly string[]): ScanContext => ({
  home,
  claudeHome: join(home, '.claude'),
  codexHome: join(home, '.codex'),
  dataDir: join(root, 'data'),
  only: false,
  projectPath: project,
  connectors: [],
  projectFiles: () => Promise.resolve(files),
})

const scan = async (files: readonly string[] = []) =>
  (await scanHarness([OPENCODE_SOURCE], contextOf(files))).items

const find = (items: readonly ScannedItem[], kind: string, name: string, group?: string) =>
  items.find(
    (item) =>
      item.kind === kind && item.name === name && (group === undefined || item.group === group),
  )

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'harness-opencode-')))
  home = join(root, 'home')
  project = join(home, 'work', 'proj')
  await mkdir(project, { recursive: true })
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('JSONC конфигов OpenCode', () => {
  it('комментарии и висячие запятые убираются только вне строк', () => {
    const json = configObjectOf(
      '{\n  // сервер\n  "url": "https://a.b/c//d", /* x */\n  "list": ["a,]", "b",],\n}',
    )

    expect(json).toEqual({ url: 'https://a.b/c//d', list: ['a,]', 'b'] })
  })

  it('битый конфиг - пусто, а не сбой скана', () => {
    expect(configObjectOf('{ "a": ')).toEqual({})
  })
})

describe('харнесс OpenCode в IDE', () => {
  it('инструкции: CLAUDE.md человека, проект копится до ~, CLAUDE.md рядом с AGENTS.md не берётся', async () => {
    await write(join(home, '.claude', 'CLAUDE.md'), '# Me\nhello')
    await write(join(home, '.config', 'opencode', 'AGENTS.md'), 'personal')
    await write(join(home, 'work', 'AGENTS.md'), 'parent rules')
    await write(join(project, 'AGENTS.md'), 'project rules')
    await write(join(project, 'CLAUDE.md'), 'skipped')
    await write(join(project, 'sub', 'CLAUDE.md'), 'nested')

    const items = (await scan(['AGENTS.md', 'CLAUDE.md', 'sub/CLAUDE.md'])).filter(
      (item) => item.kind === 'instructions' && item.level !== 'ide',
    )
    const byLabel = new Map(items.map((item) => [item.group, item]))

    expect(byLabel.get('~/.claude/CLAUDE.md')?.inactive).toBeNull()
    expect(byLabel.get('~/.config/opencode/AGENTS.md')?.inactive).toEqual({ reason: 'ide-home' })
    expect(byLabel.get('~/work/AGENTS.md')?.level).toBe('project')
    expect(byLabel.get('AGENTS.md')?.trigger).toEqual({ type: 'always' })
    expect(byLabel.has('CLAUDE.md')).toBe(false)
    expect(byLabel.get('sub/CLAUDE.md')).toMatchObject({
      level: 'folder',
      trigger: { type: 'folder', folder: 'sub' },
    })
  })

  it('свой AGENTS.md глобальной папки IDE перекрывает CLAUDE.md человека', async () => {
    await write(join(home, '.claude', 'CLAUDE.md'), 'mine')
    await write(join(root, 'data', 'opencode', 'config', 'opencode', 'AGENTS.md'), 'ide')

    const items = await scan()

    expect(find(items, 'instructions', '~/.claude/CLAUDE.md')?.inactive).toEqual({
      reason: 'shadowed',
      by: 'ide',
    })
    expect(find(items, 'instructions', '$XDG_CONFIG_HOME/opencode/AGENTS.md')?.level).toBe('ide')
  })

  it('скиллы: поздняя папка главнее, имя - папка, @имя, без описания модель не видит', async () => {
    await write(join(home, '.claude', 'skills', 'shared', 'SKILL.md'), skill('claude'))
    await write(join(home, '.agents', 'skills', 'shared', 'SKILL.md'), skill('agents'))
    await write(join(project, '.opencode', 'skills', 'shared', 'SKILL.md'), skill('project'))
    await write(join(project, '.opencode', 'skills', 'flat.md'), 'Just a body')
    await write(
      join(project, '.opencode', 'skills', 'quiet', 'SKILL.md'),
      skill('quiet', 'metadata:\n  opencode/autoinvoke: false\n'),
    )
    await write(join(home, '.config', 'opencode', 'skills', 'mine', 'SKILL.md'), skill('mine'))

    const items = await scan()
    const winner = find(items, 'skill', 'shared', '.opencode/skills')

    expect(winner).toMatchObject({
      inactive: null,
      trigger: { type: 'invoke', command: '@shared', model: true },
    })
    expect(find(items, 'skill', 'shared', '~/.agents/skills')?.inactive).toEqual({
      reason: 'shadowed',
      by: 'project',
    })
    expect(find(items, 'skill', 'shared', '~/.claude/skills')?.inactive).toEqual({
      reason: 'shadowed',
      by: 'project',
    })
    expect(find(items, 'skill', 'flat')).toMatchObject({
      trigger: { type: 'invoke', command: '@flat', model: false },
      notes: [{ type: 'no-description' }],
    })
    expect(find(items, 'skill', 'quiet')?.trigger).toEqual({
      type: 'invoke',
      command: '@quiet',
      model: false,
    })
    expect(find(items, 'skill', 'mine')).toMatchObject({
      level: 'user',
      inactive: { reason: 'ide-home' },
    })
  })

  it('агенты, команды и плагины-файлы: главный агент в IDE не выбрать, ~/.config/opencode не читается', async () => {
    await write(
      join(project, '.opencode', 'agents', 'team', 'review.md'),
      '---\ndescription: Reviews\nmode: subagent\n---\nReview.',
    )
    await write(
      join(project, '.opencode', 'modes', 'lead.md'),
      '---\ndescription: Lead\n---\nLead.',
    )
    await write(
      join(project, '.opencode', 'commands', 'ship.md'),
      '---\ndescription: Ship it\n---\nGo',
    )
    await write(join(project, '.opencode', 'plugins', 'guard.ts'), '// Blocks rm -rf\nexport {}')
    await write(
      join(home, '.config', 'opencode', 'agent', 'old.md'),
      '---\ndescription: Old\n---\n',
    )

    const items = await scan()

    expect(find(items, 'agent', 'team/review')).toMatchObject({
      inactive: null,
      trigger: { type: 'invoke', command: null, model: true },
    })
    expect(find(items, 'agent', 'lead')?.inactive).toEqual({ reason: 'ide-unsupported' })
    expect(find(items, 'agent', 'old')?.inactive).toEqual({ reason: 'ide-home' })
    expect(find(items, 'command', '/ship')).toMatchObject({
      rawDescription: 'Ship it',
      trigger: { type: 'invoke', command: '/ship', model: false },
    })
    expect(find(items, 'plugin', 'guard.ts')?.rawDescription).toBe('Blocks rm -rf')
  })

  it('конфиг проекта: JSONC, MCP v2 и v1, разрешения, плагины npm и поле instructions', async () => {
    await write(join(project, 'docs', 'a.md'), 'doc a')
    await write(join(home, 'notes.md'), 'notes')
    await write(
      join(project, 'opencode.jsonc'),
      `{
        // проектный конфиг
        "mcp": { "servers": { "docs": { "type": "remote", "url": "https://docs.example/mcp" } } },
        "permissions": [{ "action": "bash", "resource": "*", "effect": "ask" },],
        "plugins": ["opencode-foo@1.0.0", ["opencode-bar", {}]],
        "instructions": ["docs/*.md", "https://example.com/rules.md", "~/notes.md"],
      }`,
    )
    await write(
      join(project, '.opencode', 'opencode.json'),
      JSON.stringify({ mcp: { legacy: { type: 'local', command: ['npx', 'x'], enabled: false } } }),
    )
    await write(
      join(home, '.config', 'opencode', 'opencode.json'),
      JSON.stringify({ mcp: { servers: { mine: { type: 'local', command: ['mine'] } } } }),
    )

    const items = await scan(['docs/a.md', 'opencode.jsonc'])

    expect(find(items, 'mcp', 'docs')).toMatchObject({ level: 'project', inactive: null })
    expect(find(items, 'mcp', 'legacy')?.inactive).toEqual({ reason: 'disabled' })
    expect(find(items, 'mcp', 'mine')?.inactive).toEqual({ reason: 'ide-home' })
    expect(find(items, 'permissions', 'opencode.jsonc')?.trigger).toEqual({ type: 'settings' })
    expect(items.filter((item) => item.kind === 'plugin').map((item) => item.name)).toEqual([
      'opencode-foo@1.0.0',
      'opencode-bar',
    ])
    expect(find(items, 'instructions', 'docs/a.md')).toMatchObject({ level: 'project' })
    expect(find(items, 'instructions', '~/notes.md')).toMatchObject({ level: 'project' })
  })

  it('уровень IDE: коннекторы проекта и слежение за своей глобальной папкой', async () => {
    const context = {
      ...contextOf([]),
      connectors: [
        {
          serverName: 'workstation',
          kind: 'workstation',
          description: '',
          instructions: '',
          tools: [],
        },
      ],
    }
    const result = await scanHarness([OPENCODE_SOURCE], context)

    expect(find(result.items, 'mcp', 'workstation')?.level).toBe('ide')
    expect(result.watch).toContainEqual({
      dir: join(root, 'data', 'opencode', 'config', 'opencode'),
      recursive: true,
    })
  })
})
