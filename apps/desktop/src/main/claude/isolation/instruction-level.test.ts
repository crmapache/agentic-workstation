import { rm, mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { HarnessRefusal } from '../../project-harness/harness-refusal'
import { aboveOverrides } from './above-project'
import { levelLaunch, projectSettings, foreignInstructions } from './instruction-level'

/** Уровни инструкций Claude Code (ADR 0242, 0319): флаги, окружение и чужие инструкции. */

let dir = ''

beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'aw-level-')))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const put = async (path: string, text: string) => {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, text)
}

const policy = { root: '/work/app', approvedHash: 'a'.repeat(64), codexHooks: {} }

const settingsOf = async (args: readonly string[]) =>
  JSON.parse(await readFile(args[args.indexOf('--settings') + 1] ?? '', 'utf8')) as Record<
    string,
    unknown
  >

describe('обычный проект', () => {
  const launch = (level?: 'full' | 'project' | 'taskOnly') =>
    levelLaunch({ level, cwd: '/work/app', dataDir: dir, policy: null })

  it('полные и чат - ни флагов, ни окружения', async () => {
    expect(await launch('full')).toEqual({ args: [], env: {} })
    expect(await launch()).toEqual({ args: [], env: {} })
  })

  it('только задание - без слоёв настроек, навыков, CLAUDE.md и памяти', async () => {
    expect(await launch('taskOnly')).toEqual({
      args: ['--setting-sources', '', '--disable-slash-commands'],
      env: { CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' },
    })
  })

  it('только проектные - настройки проекта и файл с исключениями, без памяти человека', async () => {
    const { args, env } = await launch('project')

    expect(args.slice(0, 3)).toEqual(['--setting-sources', 'project,local', '--settings'])
    expect(await settingsOf(args)).toEqual(projectSettings('/work/app'))
    expect(env).toEqual({ CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' })
  })

  it('файл исключений не записался - задание идёт без него, как раньше', async () => {
    await put(join(dir, 'task-instructions'), 'не папка')

    expect((await launch('project')).args).toEqual(['--setting-sources', 'project,local'])
  })
})

describe('проект «только проектный харнес»', () => {
  const launch = (level?: 'full' | 'project' | 'taskOnly') =>
    levelLaunch({ level, cwd: '/work/app', dataDir: dir, policy })

  it('чат и полные - проектный уровень, скиллы IDE и отпечаток HARNESS.md', async () => {
    for (const level of [undefined, 'full', 'project'] as const) {
      const { args, env } = await launch(level)

      expect(args).toContain('project,local')
      expect(args.slice(-2)).toEqual(['--add-dir', join(dir, 'ide-skills')])
      expect(await settingsOf(args)).toMatchObject({ autoMemoryEnabled: false })
      expect(env).toEqual({
        CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
        AW_HARNESS_APPROVED_SHA256: policy.approvedHash,
      })
    }
  })

  it('только задание остаётся уже проектного', async () => {
    const { args, env } = await launch('taskOnly')

    expect(args).toEqual(['--setting-sources', '', '--disable-slash-commands'])
    expect(env).toMatchObject({ AW_HARNESS_APPROVED_SHA256: policy.approvedHash })
  })

  it('файл настроек не записался - отказ, а не запуск с полными', async () => {
    await put(join(dir, 'project-harness'), 'не папка')

    await expect(launch()).rejects.toBeInstanceOf(HarnessRefusal)
    await expect(launch()).rejects.toMatchObject({ code: 'settings' })
  })

  it('разом поднятые процессы одной папки читают целый файл', async () => {
    const launches = await Promise.all(Array.from({ length: 24 }, () => launch()))

    for (const { args } of launches) {
      expect(await settingsOf(args)).toMatchObject({ autoMemoryEnabled: false })
    }
  })
})

describe('чужие инструкции', () => {
  it('личная папка Claude и файлы всех папок выше проекта, но не сам проект', () => {
    const excluded = foreignInstructions('/Users/max/Projects/support', '/Users/max')

    expect(excluded).toContain('/Users/max/.claude/**')
    expect(excluded).toContain('/Users/max/Projects/CLAUDE.md')
    expect(excluded).toContain('/Users/max/CLAUDE.local.md')
    expect(excluded).toContain('/CLAUDE.md')
    expect(excluded.some((path) => path.startsWith('/Users/max/Projects/support/'))).toBe(false)
    expect(foreignInstructions(join('/', 'a'), '/h')).toEqual([
      '/h/.claude/**',
      '/CLAUDE.md',
      '/CLAUDE.local.md',
      '/.claude/**',
    ])
  })
})

describe('скиллы, команды и агенты папок выше', () => {
  const skill = (name: string) => `---\nname: ${name}\ndescription: d\n---\nx`

  beforeEach(async () => {
    await put(join(dir, 'home/work/.claude/skills/folder/SKILL.md'), skill('named'))
    await put(join(dir, 'home/work/.claude/skills/same/SKILL.md'), skill('same'))
    await put(join(dir, 'home/work/.claude/commands/sub/deep.md'), 'x')
    await put(join(dir, 'home/work/.claude/agents/helper.md'), skill('assistant'))
    await put(join(dir, 'home/.claude/skills/personal/SKILL.md'), skill('personal'))
    await put(join(dir, 'home/work/app/.claude/skills/same/SKILL.md'), skill('same'))
  })

  it('папка без git: выключаются поимённо, кроме тех, что есть в проекте, и личных', async () => {
    const found = await aboveOverrides(join(dir, 'home/work/app'), join(dir, 'home'))

    expect(Object.keys(found.skillOverrides ?? {}).sort()).toEqual(['folder', 'named', 'sub:deep'])
    expect(found.permissions?.deny.sort()).toEqual(['Agent(assistant)', 'Agent(helper)'])
  })

  it('проект - корень git: CLI выше не ищет, выключать нечего', async () => {
    await mkdir(join(dir, 'home/work/app/.git'))

    expect(await aboveOverrides(join(dir, 'home/work/app'), join(dir, 'home'))).toEqual({})
  })
})
