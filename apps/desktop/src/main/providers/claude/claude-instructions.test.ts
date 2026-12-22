import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import {
  instructionEnv,
  instructionArgs,
  projectSettings,
  foreignInstructions,
} from './claude-instructions'
import { scenarioArgs } from './claude-scenario-args'

/** Уровни инструкций задания у Claude Code (ADR 0242): флаги, окружение и чужие CLAUDE.md. */

const FEATURES = { allowSkipPermissions: false } as Parameters<typeof scenarioArgs>[1]

const NOTHING = { settingsFile: null, contextWindow: null }

const spec = (instructions?: 'full' | 'project' | 'taskOnly') => ({
  sessionId: '00000000-0000-4000-8000-000000000000',
  resume: false,
  model: 'sonnet',
  effort: '',
  permissionMode: 'default',
  briefing: 'Run the task.',
  accountId: '',
  instructions,
})

describe('уровни инструкций Claude Code', () => {
  it('полные - как вкладка: ни флагов, ни окружения', () => {
    expect(instructionArgs('full', null)).toEqual([])
    expect(instructionEnv('full')).toEqual({})
    expect(scenarioArgs(spec(), FEATURES, NOTHING)).not.toContain('--setting-sources')
  })

  it('только задание - без слоёв настроек, навыков, CLAUDE.md и памяти', () => {
    expect(scenarioArgs(spec('taskOnly'), FEATURES, NOTHING)).toEqual(
      expect.arrayContaining(['--setting-sources', '', '--disable-slash-commands']),
    )
    expect(instructionEnv('taskOnly')).toEqual({
      CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1',
      CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
    })
  })

  it('только проектные - настройки проекта и файл с исключениями, без памяти человека', () => {
    const args = scenarioArgs(spec('project'), FEATURES, {
      ...NOTHING,
      settingsFile: '/data/task-instructions/a.json',
    })

    expect(args).toEqual(
      expect.arrayContaining([
        '--setting-sources',
        'project,local',
        '--settings',
        '/data/task-instructions/a.json',
      ]),
    )
    expect(args).not.toContain('--disable-slash-commands')
    expect(instructionEnv('project')).toEqual({ CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' })
  })

  it('исключения: личная папка Claude и файлы всех папок выше проекта, но не сам проект', () => {
    const excluded = foreignInstructions('/Users/max/Projects/support', '/Users/max')

    expect(excluded).toContain('/Users/max/.claude/**')
    expect(excluded).toContain('/Users/max/Projects/CLAUDE.md')
    expect(excluded).toContain('/Users/max/CLAUDE.local.md')
    expect(excluded).toContain('/Users/max/.claude/**')
    expect(excluded).toContain('/CLAUDE.md')
    expect(excluded.some((path) => path.startsWith('/Users/max/Projects/support/'))).toBe(false)
    expect(projectSettings('/Users/max/Projects/support', '/Users/max')).toEqual({
      claudeMdExcludes: excluded,
    })
    expect(foreignInstructions(join('/', 'a'), '/h')).toEqual([
      '/h/.claude/**',
      '/CLAUDE.md',
      '/CLAUDE.local.md',
      '/.claude/**',
    ])
  })
})
