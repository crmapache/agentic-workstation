import { rm, mkdir, mkdtemp, symlink, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { SkillPlaces } from '../skills/ide-skill'
import { SKILL_MARK, installIdeSkill } from '../skills/ide-skill'
import { walkthroughSkill, WALKTHROUGH_SKILL } from './walkthrough-skill'

let root = ''
let places: SkillPlaces

const skillOf = (skills: string) =>
  readFile(join(skills, 'walkthrough', 'SKILL.md'), 'utf8').catch(() => null)

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'aw-skill-'))
  places = {
    claude: join(root, 'claude', 'skills'),
    codex: join(root, 'codex', 'skills'),
    agents: join(root, 'agents', 'skills'),
  }
})

afterEach(() => rm(root, { recursive: true, force: true }))

describe('walkthroughSkill', () => {
  it('is a skill only the user starts, with the request and the start tool', () => {
    const text = walkthroughSkill()

    expect(text).toMatch(/^---\nname: walkthrough\n/)
    expect(text).toContain('disable-model-invocation: true')
    expect(text).toContain('allowed-tools: mcp__walkthrough__start')
    // Codex «$ARGUMENTS» не подставит: где просьба, сказано и словами.
    expect(text).toContain('What to show is the text they wrote after /walkthrough: $ARGUMENTS')
    expect(text).toContain(SKILL_MARK)
  })
})

describe('installIdeSkill', () => {
  it('writes the skill for Claude and Codex, and rewrites an old copy of its own', async () => {
    await mkdir(join(places.claude, 'walkthrough'), { recursive: true })
    await writeFile(join(places.claude, 'walkthrough', 'SKILL.md'), `old\n${SKILL_MARK}\n`)

    await installIdeSkill(WALKTHROUGH_SKILL, places)

    expect(await skillOf(places.claude)).toBe(walkthroughSkill())
    expect(await skillOf(places.codex)).toBe(walkthroughSkill())
  })

  it('leaves a skill of the user with the same name alone', async () => {
    await mkdir(join(places.claude, 'walkthrough'), { recursive: true })
    await writeFile(join(places.claude, 'walkthrough', 'SKILL.md'), 'my own walkthrough')

    await installIdeSkill(WALKTHROUGH_SKILL, places)

    expect(await skillOf(places.claude)).toBe('my own walkthrough')
  })

  // Мост человека ссылками отдаёт скиллы Claude в ~/.agents/skills, которые читает и Codex.
  it('gives Codex no second copy when the shared folder already has the skill', async () => {
    await installIdeSkill(WALKTHROUGH_SKILL, places)
    await mkdir(places.agents, { recursive: true })
    await symlink(join(places.claude, 'walkthrough'), join(places.agents, 'walkthrough'))

    await installIdeSkill(WALKTHROUGH_SKILL, places)

    expect(await skillOf(places.codex)).toBeNull()
    expect(await skillOf(places.agents)).toBe(walkthroughSkill())
  })

  // Общие скиллы ссылкой: папка Codex - это папка Claude. Запись Claude её и закрывает.
  it('keeps the skill when the Codex folder is a link to the Claude folder', async () => {
    await mkdir(places.claude, { recursive: true })
    await mkdir(join(root, 'codex'), { recursive: true })
    await symlink(places.claude, places.codex)
    await mkdir(places.agents, { recursive: true })
    await symlink(join(places.claude, 'walkthrough'), join(places.agents, 'walkthrough'))

    for (let run = 0; run < 3; run += 1) await installIdeSkill(WALKTHROUGH_SKILL, places)

    expect(await skillOf(places.claude)).toBe(walkthroughSkill())
  })

  it('keeps the Codex copy when the shared folder is the Codex folder', async () => {
    await mkdir(places.codex, { recursive: true })
    await mkdir(join(root, 'agents'), { recursive: true })
    await symlink(places.codex, places.agents)

    for (let run = 0; run < 2; run += 1) await installIdeSkill(WALKTHROUGH_SKILL, places)

    expect(await skillOf(places.codex)).toBe(walkthroughSkill())
  })
})
