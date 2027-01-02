import { rm, mkdir, mkdtemp, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { ScanContext } from '../../scan/found-item'
import type { ScannedItem } from '../../scan/harness-scan'
import { scanHarness } from '../../scan/harness-scan'
import { panelBriefing } from '../../../acp/acp-briefing'
import { ANTIGRAVITY_SOURCE } from './antigravity-source'

let root = ''
let home = ''
let repo = ''
let project = ''
let gemini = ''

const write = async (path: string, text: string) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
}

const skill = (name: string, description: string) =>
  `---\nname: ${name}\ndescription: ${description}\n---\nBody\n`

const rule = (meta: string, body = 'Rule body') => `---\n${meta}\n---\n${body}\n`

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
  (await scanHarness([ANTIGRAVITY_SOURCE], contextOf(files))).items

const find = (items: readonly ScannedItem[], kind: string, name: string, group?: string) =>
  items.find(
    (item) =>
      item.kind === kind && item.name === name && (group === undefined || item.group === group),
  )

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'harness-agy-')))
  home = join(root, 'home')
  repo = join(home, 'repo')
  project = join(repo, 'app')
  // Папка gemini IDE - та, что IDE передаёт `agy` флагом `--gemini-dir`.
  gemini = join(root, 'data', 'antigravity', 'gemini')
  await mkdir(join(repo, '.git'), { recursive: true })
  await mkdir(project, { recursive: true })
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('харнесс Antigravity в IDE', () => {
  it('~/.gemini человека в IDE не читается, своя папка gemini - уровень IDE, встроенное - builtin', async () => {
    await write(join(home, '.gemini', 'GEMINI.md'), 'personal')
    await write(join(home, '.gemini', 'config', 'rules', 'style.md'), rule('trigger: always_on'))
    await write(
      join(home, '.gemini', 'config', 'skills', 'mine', 'SKILL.md'),
      skill('mine', 'Mine'),
    )
    await write(
      join(home, '.gemini', 'config', 'mcp_config.json'),
      JSON.stringify({ mcpServers: { db: { command: 'db-mcp' } } }),
    )
    await write(join(gemini, 'config', 'AGENTS.md'), 'ide rules')
    await write(
      join(gemini, 'antigravity-cli', 'builtin', 'skills', 'guide', 'SKILL.md'),
      skill('guide', 'Guide'),
    )
    await write(
      join(gemini, 'antigravity-cli', 'builtin', 'plugins', 'swarm', 'plugin.json'),
      '{"name":"swarm"}',
    )
    await write(
      join(gemini, 'config', 'config.json'),
      JSON.stringify({ plugins: { swarm: { enabled: false } } }),
    )

    const items = await scan()

    expect(find(items, 'instructions', '~/.gemini/GEMINI.md')?.inactive).toEqual({
      reason: 'ide-home',
    })
    expect(find(items, 'rule', 'style')).toMatchObject({
      level: 'user',
      inactive: { reason: 'ide-home' },
    })
    expect(find(items, 'skill', 'mine')?.inactive).toEqual({ reason: 'ide-home' })
    expect(find(items, 'mcp', 'db')?.inactive).toEqual({ reason: 'ide-home' })
    expect(find(items, 'instructions', '--gemini-dir/config/AGENTS.md')).toMatchObject({
      level: 'ide',
      inactive: null,
    })
    expect(find(items, 'skill', 'guide')).toMatchObject({ level: 'builtin', inactive: null })
    expect(find(items, 'plugin', 'swarm')?.inactive).toEqual({ reason: 'disabled' })
  })

  it('правила проекта: trigger решает, когда правило работает', async () => {
    const rules = join(project, '.agents', 'rules')
    await write(join(rules, 'always.md'), rule('trigger: always_on'))
    await write(join(rules, 'ts.md'), rule('trigger: glob\nglobs: src/**/*.ts, test/**/*.ts'))
    await write(join(rules, 'py.md'), rule('trigger: glob\nglob: "**/*.py"'))
    await write(join(rules, 'model.md'), rule('trigger: model_decision\ndescription: Use for SQL'))
    await write(join(rules, 'vague.md'), rule('trigger: model_decision'))
    await write(join(rules, 'manual.md'), rule('trigger: manual'))
    await write(join(rules, 'broken.md'), rule('trigger: alwaysOn'))
    await write(join(rules, 'big.md'), rule('trigger: always_on', 'x'.repeat(25_000)))
    await write(join(rules, 'deep', 'nested.md'), rule('trigger: always_on'))

    const items = await scan(['src/a.ts'])

    expect(find(items, 'rule', 'always')).toMatchObject({
      level: 'project',
      trigger: { type: 'always' },
    })
    expect(find(items, 'rule', 'always')?.startTokens).toBeGreaterThan(0)
    expect(find(items, 'rule', 'ts')).toMatchObject({
      level: 'folder',
      trigger: { type: 'paths', globs: ['src/**/*.ts', 'test/**/*.ts'] },
      notes: [],
    })
    expect(find(items, 'rule', 'py')?.notes).toEqual([{ type: 'no-match' }])
    expect(find(items, 'rule', 'model')?.trigger).toEqual({
      type: 'invoke',
      command: null,
      model: true,
    })
    expect(find(items, 'rule', 'vague')?.notes).toEqual([{ type: 'no-description' }])
    expect(find(items, 'rule', 'manual')).toMatchObject({
      trigger: { type: 'invoke', command: '@manual', model: false },
      inactive: { reason: 'ide-unsupported' },
    })
    expect(find(items, 'rule', 'broken')).toMatchObject({
      inactive: { reason: 'disabled' },
      notes: [{ type: 'ignored', field: 'trigger' }],
    })
    expect(find(items, 'rule', 'big')?.notes).toEqual([{ type: 'over-limit', limit: 24_000 }])
    // Только прямые дети rules/.
    expect(find(items, 'rule', 'deep/nested')).toBeUndefined()
  })

  it('скиллы: проект главнее глобальной папки, та - встроенного; воркфлоу и субагенты', async () => {
    await write(
      join(project, '.agents', 'skills', 'shared', 'SKILL.md'),
      skill('shared', 'Project'),
    )
    await write(join(gemini, 'config', 'skills', 'shared', 'SKILL.md'), skill('shared', 'IDE'))
    await write(
      join(gemini, 'antigravity-cli', 'builtin', 'skills', 'shared', 'SKILL.md'),
      skill('shared', 'Builtin'),
    )
    await write(
      join(project, '.agents', 'workflows', 'deploy.md'),
      '---\ndescription: Deploy\n---\nSteps',
    )
    await write(join(project, '.agents', 'agents', 'helper.md'), '---\ndescription: Helps\n---\nHi')
    await write(join(project, '.agents', 'agents', 'pro', 'agent.md'), '---\nname: pro\n---\nHi')

    const items = await scan()
    const shared = items.filter((item) => item.kind === 'skill' && item.name === 'shared')

    expect(shared.map((item) => [item.level, item.inactive])).toEqual([
      ['builtin', { reason: 'shadowed', by: 'project' }],
      ['ide', { reason: 'shadowed', by: 'project' }],
      ['project', null],
    ])
    expect(find(items, 'skill', 'shared', '.agents/skills')?.trigger).toEqual({
      type: 'invoke',
      command: '/shared',
      model: true,
    })
    expect(find(items, 'command', '/deploy')?.trigger).toEqual({
      type: 'invoke',
      command: '/deploy',
      model: false,
    })
    expect(find(items, 'agent', 'helper')?.trigger).toEqual({
      type: 'invoke',
      command: null,
      model: true,
    })
    expect(find(items, 'agent', 'pro')?.notes).toEqual([{ type: 'no-description' }])
  })

  it('проект до корня git, вложенные папки, хуки, MCP и плагины проекта', async () => {
    await write(join(repo, 'AGENTS.md'), 'repo rules')
    await write(join(home, 'AGENTS.md'), 'above git root - not read')
    await write(join(project, 'GEMINI.md'), 'app rules')
    await write(join(project, 'pkg', 'AGENTS.md'), 'pkg rules')
    await write(join(project, 'pkg', '.agents', 'rules', 'local.md'), rule('trigger: always_on'))
    await write(join(project, '.agents', 'scripts', 'lint.sh'), '#!/bin/sh\neslint .')
    await write(
      join(project, '.agents', 'hooks.json'),
      JSON.stringify({
        lint: {
          PostToolUse: [{ matcher: 'run_command', hooks: [{ command: './scripts/lint.sh' }] }],
        },
        gate: { enabled: false, PreInvocation: [{ command: 'echo hi' }] },
      }),
    )
    await write(
      join(project, '.agents', 'mcp_config.json'),
      JSON.stringify({ mcpServers: { docs: { url: 'https://docs.example/mcp' } } }),
    )
    await write(join(project, '.agents', 'plugins', 'kit', 'plugin.json'), '{"description":"Kit"}')
    await write(
      join(project, '.agents', 'plugins', 'kit', 'skills', 'k', 'SKILL.md'),
      skill('k', 'K'),
    )

    const files = ['GEMINI.md', 'pkg/AGENTS.md', 'pkg/.agents/rules/local.md', '.agents/hooks.json']
    const items = await scan(files)
    const instructions = items
      .filter((item) => item.kind === 'instructions')
      .map((item) => item.group)

    expect(instructions).toContain('~/repo/AGENTS.md')
    expect(instructions).toContain('GEMINI.md')
    expect(instructions).not.toContain('~/AGENTS.md')
    expect(find(items, 'instructions', 'pkg/AGENTS.md')).toMatchObject({
      level: 'folder',
      trigger: { type: 'folder', folder: 'pkg' },
    })
    expect(find(items, 'rule', 'local')).toMatchObject({
      level: 'folder',
      trigger: { type: 'folder', folder: 'pkg' },
    })
    expect(find(items, 'hook', 'lint · lint.sh')).toMatchObject({
      file: join(project, '.agents', 'scripts', 'lint.sh'),
      trigger: { type: 'event', event: 'PostToolUse', matcher: 'run_command' },
      inactive: null,
    })
    expect(
      items.find((item) => item.kind === 'hook' && item.name.startsWith('gate · '))?.inactive,
    ).toEqual({ reason: 'disabled' })
    expect(find(items, 'mcp', 'docs')).toMatchObject({ level: 'project', inactive: null })
    expect(find(items, 'plugin', 'kit')).toMatchObject({ inactive: null, rawDescription: 'Kit' })
    expect(find(items, 'skill', 'kit:k')).toMatchObject({ slot: null })
  })

  it('уровень IDE - указания, которые IDE дописывает к промпту agy', async () => {
    const items = await scan()
    const briefing = find(items, 'instructions', 'Agentic Workstation briefing')

    expect(briefing?.content).toContain(panelBriefing('Antigravity'))
    expect(briefing?.content).toContain('appended to the system prompt')
  })
})
