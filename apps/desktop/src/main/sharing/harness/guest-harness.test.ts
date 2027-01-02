import { rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { ScanContext } from '../../harness/scan/found-item'
import { scanHarness } from '../../harness/scan/harness-scan'
import { HARNESS_SOURCES } from '../../harness/sources/harness-sources'
import { packHarness, harnessBriefing } from './guest-harness'

let root = ''

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'aw-guest-harness-'))
})

afterEach(() => rm(root, { recursive: true, force: true }))

const put = async (path: string, text: string) => {
  await mkdir(dirname(join(root, path)), { recursive: true })
  await writeFile(join(root, path), text)
}

const context = (): ScanContext => ({
  home: root,
  claudeHome: join(root, '.claude'),
  codexHome: join(root, '.codex'),
  dataDir: join(root, 'data'),
  only: false,
  projectPath: join(root, 'project'),
  connectors: [],
  projectFiles: () => Promise.resolve(['src/a.ts', 'src/CLAUDE.md']),
})

const scan = async (provider: 'claude' | 'codex') =>
  (
    await scanHarness(
      HARNESS_SOURCES.filter((source) => source.provider === provider),
      context(),
    )
  ).items

const SKILL = '---\nname: ship\ndescription: Ships the release.\n---\nDo it.\n'

describe('харнес гостя', () => {
  it('Claude: инструкции текстом, правила под файлы и скиллы - путями', async () => {
    await put('.claude/CLAUDE.md', 'Answer in Spanish.')
    await put('project/CLAUDE.md', 'Use pnpm.')
    await put('project/.claude/rules/ts.md', '---\npaths:\n  - "src/**"\n---\nNo any.')
    await put('project/.claude/skills/ship/SKILL.md', SKILL)
    await put(
      'project/.claude/agents/critic.md',
      '---\nname: critic\ndescription: Finds holes.\n---\nBe strict.',
    )

    const pack = await packHarness(await scan('claude'))

    expect(pack.instructions).toContain('Answer in Spanish.')
    expect(pack.instructions).toContain('Use pnpm.')
    expect(pack.instructions).not.toContain('No any.')
    expect(pack.scoped).toContainEqual({
      globs: ['src/**'],
      path: join(root, 'project/.claude/rules/ts.md'),
    })
    expect(pack.skills).toEqual([
      {
        name: 'ship',
        description: 'Ships the release.',
        path: join(root, 'project/.claude/skills/ship/SKILL.md'),
      },
    ])
    expect(pack.agents.map((agent) => agent.name)).toEqual(['critic'])
    expect(harnessBriefing(pack)).toContain('ship: Ships the release.')
  })

  it('Codex: инструкции проекта он читает у гостя сам, едут только личные', async () => {
    await put('.codex/AGENTS.md', 'Personal rule.')
    await put('project/AGENTS.md', 'Project rule.')
    await put('.agents/skills/ship/SKILL.md', SKILL)

    const pack = await packHarness(await scan('codex'), (item) => item.level === 'project')

    expect(pack.instructions).toContain('Personal rule.')
    expect(pack.instructions).not.toContain('Project rule.')
    expect(pack.skills.map((skill) => skill.name)).toContain('ship')
  })

  it('нет ничего - модели ничего не говорится', async () => {
    expect(harnessBriefing(await packHarness(await scan('claude')))).toBe('')
  })
})
