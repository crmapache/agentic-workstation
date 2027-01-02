import { rm, mkdir, mkdtemp, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { ScanContext } from '../../scan/found-item'
import type { ScannedItem } from '../../scan/harness-scan'
import { scanHarness } from '../../scan/harness-scan'
import { sharedBriefing } from '../../../acp/acp-briefing'
import { kimiProfileText } from '../../../kimi/kimi-profile'
import { KIMI_SOURCE } from './kimi-source'

let root = ''
let home = ''
let repo = ''
let project = ''
let kimiHome = ''

const write = async (path: string, text: string) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
}

const skill = (name: string, description: string, extra = '') =>
  `---\nname: ${name}\n${description ? `description: ${description}\n` : ''}${extra}---\nBody\n`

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
  (await scanHarness([KIMI_SOURCE], contextOf(files))).items

const find = (items: readonly ScannedItem[], kind: string, name: string, group?: string) =>
  items.find(
    (item) =>
      item.kind === kind && item.name === name && (group === undefined || item.group === group),
  )

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'harness-kimi-')))
  home = join(root, 'home')
  repo = join(home, 'repo')
  project = join(repo, 'app')
  // Своя папка Kimi у IDE - `KIMI_CODE_HOME` запуска `kimi acp`.
  kimiHome = join(root, 'data', 'kimi', 'home')
  await mkdir(join(repo, '.git'), { recursive: true })
  await mkdir(project, { recursive: true })
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('харнесс Kimi в IDE', () => {
  it('инструкции: своя папка IDE, ~/.agents, от корня git к проекту; ~/.kimi-code не читается', async () => {
    await write(join(kimiHome, 'AGENTS.md'), 'ide')
    await write(join(home, '.agents', 'agents.md'), 'generic')
    await write(join(home, '.kimi-code', 'AGENTS.md'), 'personal')
    await write(join(repo, 'AGENTS.md'), 'repo')
    await write(join(project, '.kimi-code', 'AGENTS.md'), 'dot')
    await write(join(project, 'agents.md'), 'app')
    await write(join(project, 'pkg', 'AGENTS.md'), 'pkg')

    const items = (await scan(['agents.md', 'pkg/AGENTS.md', '.kimi-code/AGENTS.md'])).filter(
      (item) => item.kind === 'instructions' && item.name !== 'Agentic Workstation briefing',
    )

    expect(items.map((item) => [item.group, item.level, item.inactive?.reason ?? null])).toEqual([
      ['$KIMI_CODE_HOME/AGENTS.md', 'ide', null],
      ['~/.agents/agents.md', 'user', null],
      ['~/repo/AGENTS.md', 'project', null],
      ['.kimi-code/AGENTS.md', 'project', null],
      ['agents.md', 'project', null],
      ['~/.kimi-code/AGENTS.md', 'user', 'ide-home'],
      ['pkg/AGENTS.md', 'folder', null],
    ])
    expect(find(items, 'instructions', 'pkg/AGENTS.md')?.trigger).toEqual({
      type: 'folder',
      folder: 'pkg',
    })
  })

  it('AGENTS.md вместе больше 32 KB - предупреждение Kimi у каждого файла', async () => {
    await write(join(kimiHome, 'AGENTS.md'), 'a'.repeat(20_000))
    await write(join(project, 'AGENTS.md'), 'b'.repeat(20_000))

    const items = await scan()

    expect(find(items, 'instructions', '$KIMI_CODE_HOME/AGENTS.md')?.notes).toEqual([
      { type: 'over-limit', limit: 32_768 },
    ])
    expect(find(items, 'instructions', 'AGENTS.md')?.notes).toEqual([
      { type: 'over-limit', limit: 32_768 },
    ])
  })

  it('скиллы: проект главнее своей папки IDE, та - ~/.agents; виды и пропущенные Kimi', async () => {
    await write(
      join(project, '.kimi-code', 'skills', 'shared', 'SKILL.md'),
      skill('shared', 'Proj'),
    )
    await write(join(kimiHome, 'skills', 'shared', 'SKILL.md'), skill('shared', 'IDE'))
    await write(join(home, '.agents', 'skills', 'Shared', 'SKILL.md'), skill('Shared', 'Generic'))
    await write(join(home, '.agents', 'skills', 'quick.md'), 'Quick helper\n\nMore')
    await write(join(project, '.agents', 'skills', 'broken', 'SKILL.md'), skill('broken', ''))
    await write(
      join(project, '.agents', 'skills', 'flowy', 'SKILL.md'),
      skill('flowy', 'F', 'type: flow\n'),
    )
    await write(
      join(project, '.agents', 'skills', 'odd', 'SKILL.md'),
      skill('odd', 'O', 'type: magic\n'),
    )
    await write(
      join(project, '.agents', 'skills', 'hidden', 'SKILL.md'),
      skill('hidden', 'H', 'disable-model-invocation: true\n'),
    )
    await write(
      join(project, '.agents', 'skills', 'group', 'inner', 'SKILL.md'),
      skill('inner', 'I'),
    )
    await write(join(home, '.kimi-code', 'skills', 'mine', 'SKILL.md'), skill('mine', 'M'))

    const items = await scan()

    expect(find(items, 'skill', 'shared', '.kimi-code/skills')).toMatchObject({
      inactive: null,
      trigger: { type: 'invoke', command: '/skill:shared', model: true },
    })
    expect(find(items, 'skill', 'shared', '$KIMI_CODE_HOME/skills')?.inactive).toEqual({
      reason: 'shadowed',
      by: 'project',
    })
    // Имена Kimi сравнивает без регистра.
    expect(find(items, 'skill', 'Shared', '~/.agents/skills')?.inactive).toEqual({
      reason: 'shadowed',
      by: 'project',
    })
    expect(find(items, 'skill', 'quick')).toMatchObject({
      inactive: null,
      rawDescription: 'Quick helper',
      notes: [],
    })
    expect(find(items, 'skill', 'broken')).toMatchObject({
      inactive: { reason: 'disabled' },
      notes: [{ type: 'ignored', field: 'description' }],
    })
    expect(find(items, 'skill', 'flowy')?.trigger).toEqual({
      type: 'invoke',
      command: '/skill:flowy',
      model: false,
    })
    expect(find(items, 'skill', 'odd')?.notes).toEqual([{ type: 'ignored', field: 'type' }])
    expect(find(items, 'skill', 'hidden')?.trigger).toMatchObject({ model: false })
    expect(find(items, 'skill', 'inner')?.inactive).toBeNull()
    expect(find(items, 'skill', 'mine')?.inactive).toEqual({ reason: 'ide-home' })
  })

  it('агенты: профиль IDE - не агент, файл без шапки Kimi не берёт, проект главнее', async () => {
    await write(join(kimiHome, 'agents', 'agent.md'), kimiProfileText(sharedBriefing('Kimi Code')))
    await write(join(kimiHome, 'agents', 'helper.md'), '---\ndescription: IDE helper\n---\nHi')
    await write(
      join(project, '.kimi-code', 'agents', 'helper.md'),
      '---\ndescription: Project helper\nwhenToUse: On reviews\n---\nHi',
    )
    await write(join(project, '.agents', 'agents', 'notes.md'), '# Just notes')

    const items = await scan()
    const agents = items.filter((item) => item.kind === 'agent')

    expect(agents.map((item) => [item.name, item.group, item.inactive])).toEqual([
      ['helper', '.kimi-code/agents', null],
      ['helper', '$KIMI_CODE_HOME/agents', { reason: 'shadowed', by: 'project' }],
    ])
    expect(agents[0]?.rawDescription).toBe('Project helper On reviews')
  })

  it('хуки config.toml, MCP: проект без доверия, папка человека не читается', async () => {
    await write(
      join(kimiHome, 'config.toml'),
      'default_model = "k"\n\n[[hooks]]\nevent = "PreToolUse"\nmatcher = "Bash"\ncommand = "echo guard"\ntimeout = 5\n',
    )
    await write(
      join(home, '.kimi-code', 'config.toml'),
      '[[hooks]]\nevent = "Stop"\ncommand = "say done"\n',
    )
    await write(
      join(home, '.kimi-code', 'mcp.json'),
      JSON.stringify({ mcpServers: { mine: { command: 'mine' } } }),
    )
    await write(
      join(project, '.mcp.json'),
      JSON.stringify({ mcpServers: { proj: { command: 'p' } } }),
    )
    await write(
      join(project, '.kimi-code', 'mcp.json'),
      JSON.stringify({ mcpServers: { local: { url: 'https://x.example/mcp' } } }),
    )
    await write(
      join(project, '.kimi-code', 'local.toml'),
      '[permissions]\nallow = ["Bash(git *)"]\n\n[providers.x]\napi_key = "sk-secret"\n',
    )

    const items = await scan()
    const hooks = items.filter((item) => item.kind === 'hook')

    expect(hooks.map((item) => [item.trigger, item.level, item.inactive])).toEqual([
      [{ type: 'event', event: 'PreToolUse', matcher: 'Bash' }, 'ide', null],
      [{ type: 'event', event: 'Stop', matcher: '' }, 'user', { reason: 'ide-home' }],
    ])
    expect(find(items, 'mcp', 'mine')?.inactive).toEqual({ reason: 'ide-home' })
    expect(find(items, 'mcp', 'proj')?.inactive).toEqual({ reason: 'untrusted' })
    expect(find(items, 'mcp', 'local')?.inactive).toEqual({ reason: 'untrusted' })

    const local = find(items, 'permissions', '.kimi-code/local.toml')

    expect(local?.inactive).toEqual({ reason: 'untrusted' })
    expect(local?.content).toContain('Bash(git *)')
    expect(local?.content).not.toContain('sk-secret')
  })

  it('уровень IDE - указания из профиля агента', async () => {
    const items = await scan()
    const briefing = find(items, 'instructions', 'Agentic Workstation briefing')

    expect(briefing?.content).toContain(sharedBriefing('Kimi Code'))
    expect(briefing?.content).toContain('agent profile file')
  })
})
