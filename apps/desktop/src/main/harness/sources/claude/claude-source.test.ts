import { rmSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

import { it, expect, afterAll, describe, beforeAll } from 'vitest'

import type { ScanContext } from '../../scan/found-item'
import { applyRank } from '../../scan/harness-scan'
import { SKILL_MARK } from '../../../skills/ide-skill'
import { CLAUDE_SOURCE } from './claude-source'

const root = mkdtempSync(join(tmpdir(), 'harness-claude-'))
const home = join(root, 'home')
const claudeHome = join(home, '.claude')
const project = join(root, 'project')

const put = (path: string, text: string) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

const skillText = (name: string, description: string, extra = '') =>
  `---\nname: ${name}\ndescription: ${description}\n${extra}---\nBody of ${name}\n`

beforeAll(() => {
  put(join(claudeHome, 'CLAUDE.md'), '# Tone\nBe brief.\n# Ports\nUse the registry.\n')
  put(join(claudeHome, 'skills', 'deploy', 'SKILL.md'), skillText('deploy', 'Ship it'))
  put(
    join(claudeHome, 'skills', 'walkthrough', 'SKILL.md'),
    `${skillText('walkthrough', 'Show')}${SKILL_MARK}\n`,
  )
  put(join(claudeHome, 'agents', 'reviewer.md'), skillText('reviewer', 'Personal reviewer'))
  put(join(claudeHome, 'agents', 'ROUTING.md'), '# Not an agent\n')
  put(
    join(claudeHome, 'settings.json'),
    JSON.stringify({
      hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo done' }] }] },
      permissions: { allow: ['Bash(git status)'] },
    }),
  )
  put(
    join(home, '.claude.json'),
    JSON.stringify({ mcpServers: { notion: { command: 'npx', args: ['notion'] } } }),
  )
  put(join(project, 'CLAUDE.md'), '# Project\nRules here.\n')
  put(join(project, 'apps', 'web', 'CLAUDE.md'), 'Web rules.\n')
  put(
    join(project, '.claude', 'skills', 'deploy', 'SKILL.md'),
    skillText('deploy', 'Project deploy'),
  )
  put(join(project, '.claude', 'agents', 'reviewer.md'), skillText('reviewer', 'Project reviewer'))
  put(
    join(project, '.claude', 'rules', 'api.md'),
    '---\npaths:\n  - "src/api/**"\n---\nValidate input.\n',
  )
  put(join(project, '.claude', 'rules', 'always.md'), 'Write tests.\n')
})

afterAll(() => rmSync(root, { recursive: true, force: true }))

const context: ScanContext = {
  home,
  claudeHome,
  codexHome: join(home, '.codex'),
  dataDir: join(root, 'data'),
  only: false,
  projectPath: project,
  connectors: [
    {
      serverName: 'gmail-work',
      kind: 'gmail',
      description: '',
      instructions: '',
      tools: ['search'],
    },
  ],
  projectFiles: () => Promise.resolve(['CLAUDE.md', 'apps/web/CLAUDE.md', 'src/app.ts']),
}

const scan = async () => applyRank(await CLAUDE_SOURCE.scan(context), CLAUDE_SOURCE.rank)

describe('CLAUDE_SOURCE', () => {
  it('splits instructions by section and keeps nested ones at the folder level', async () => {
    const items = await scan()
    const names = items
      .filter((item) => item.kind === 'instructions')
      .map((item) => `${item.level} ${item.name}`)

    expect(names).toContain('user Tone')
    expect(names).toContain('user Ports')
    expect(names).toContain('folder apps/web/CLAUDE.md')
    expect(names).toContain('ide Agentic Workstation briefing')
  })

  it('lets the personal skill win over the project one and the project agent over the personal one', async () => {
    const items = await scan()
    const deploy = items.filter((item) => item.kind === 'skill' && item.name === 'deploy')
    const reviewer = items.filter((item) => item.kind === 'agent' && item.name === 'reviewer')

    expect(deploy.find((item) => item.level === 'project')?.inactive).toEqual({
      reason: 'shadowed',
      by: 'user',
    })
    expect(deploy.find((item) => item.level === 'user')?.inactive).toBeNull()
    expect(reviewer.find((item) => item.level === 'user')?.inactive).toEqual({
      reason: 'shadowed',
      by: 'project',
    })
  })

  it('puts the skill the IDE keeps at the IDE level and skips agent files without frontmatter', async () => {
    const items = await scan()

    expect(items.find((item) => item.name === 'walkthrough')?.level).toBe('ide')
    expect(items.some((item) => item.name === 'ROUTING')).toBe(false)
  })

  it('scopes path rules to the folder level and notes masks that match nothing', async () => {
    const items = await scan()
    const api = items.find((item) => item.kind === 'rule' && item.name === 'api')
    const always = items.find((item) => item.kind === 'rule' && item.name === 'always')

    expect(api?.level).toBe('folder')
    expect(api?.trigger).toEqual({ type: 'paths', globs: ['src/api/**'] })
    expect(api?.notes).toEqual([{ type: 'no-match' }])
    expect(always?.level).toBe('project')
    expect(always?.startTokens).toBeGreaterThan(0)
  })

  it('marks the person MCP servers as not in IDE chats and lists the connectors', async () => {
    const items = await scan()

    expect(items.find((item) => item.name === 'notion')?.inactive).toEqual({ reason: 'ide-mcp' })
    expect(items.find((item) => item.name === 'gmail-work')).toMatchObject({
      level: 'ide',
      inactive: null,
    })
    expect(items.some((item) => item.kind === 'hook')).toBe(true)
    expect(items.some((item) => item.kind === 'permissions')).toBe(true)
  })
})
