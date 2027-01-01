import { rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { HarnessItem } from '@shared/harness'

import { CLAUDE_SOURCE } from '../sources/claude/claude-source'
import { CODEX_SOURCE } from '../sources/codex/codex-source'
import { KIMI_SOURCE } from '../sources/kimi/kimi-source'
import type { ScanContext } from './found-item'
import { scanHarness } from './harness-scan'

/** Вид Harness в проекте «только проектный харнес» (ADR 0319) говорит, что на деле работает. */

let dir = ''

const put = async (path: string, text: string) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
}

const skill = (name: string) => `---\nname: ${name}\ndescription: d\n---\nbody`

const context = (only: ScanContext['only']): ScanContext => ({
  home: dir,
  claudeHome: join(dir, '.claude'),
  codexHome: join(dir, '.codex'),
  dataDir: join(dir, 'data'),
  projectPath: join(dir, 'work', 'app'),
  connectors: [],
  only,
  projectFiles: () => Promise.resolve([]),
})

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'aw-only-'))

  const app = join(dir, 'work', 'app')
  const hooks = JSON.stringify({
    hooks: { Stop: [{ hooks: [{ type: 'command', command: 'true' }] }] },
  })

  await Promise.all([
    put(join(dir, '.claude', 'CLAUDE.md'), 'mine'),
    put(join(dir, '.claude', 'skills', 'same', 'SKILL.md'), skill('same')),
    put(join(dir, '.codex', 'AGENTS.md'), 'mine'),
    put(join(dir, '.codex', 'config.toml'), 'project_doc_max_bytes = 500000'),
    put(join(dir, '.agents', 'skills', 'mine', 'SKILL.md'), skill('mine')),
    put(join(dir, '.git', 'HEAD'), ''),
    put(join(dir, 'work', 'CLAUDE.md'), 'above'),
    put(join(dir, 'work', 'AGENTS.md'), 'above'),
    put(join(app, 'CLAUDE.md'), 'ours'),
    put(join(app, 'AGENTS.md'), 'x'.repeat(40_000)),
    put(join(app, '.claude', 'skills', 'same', 'SKILL.md'), skill('same')),
    put(join(app, '.codex', 'hooks.json'), hooks),
    put(
      join(dir, 'data', 'ide-skills', '.claude', 'skills', 'canvas', 'SKILL.md'),
      skill('canvas'),
    ),
  ])
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const scan = async (only: ScanContext['only']) => {
  const { items } = await scanHarness([CLAUDE_SOURCE, CODEX_SOURCE, KIMI_SOURCE], context(only))

  return (provider: HarnessItem['provider'], file: string) => {
    const found = items.find((item) => item.provider === provider && item.file === join(dir, file))

    if (!found) throw new Error(`${provider} has no ${file}`)

    return found
  }
}

describe('вид Harness в проекте без личного слоя', () => {
  it('личное и папки выше - выключены, проектное и скиллы IDE - работают', async () => {
    const at = await scan({ approvedHooks: new Set() })
    const off = { reason: 'project-only' }

    expect(at('claude', '.claude/CLAUDE.md').inactive).toEqual(off)
    expect(at('claude', '.claude/skills/same/SKILL.md').inactive).toEqual(off)
    expect(at('claude', 'work/CLAUDE.md').inactive).toEqual(off)
    expect(at('codex', '.codex/AGENTS.md').inactive).toEqual(off)
    expect(at('codex', '.agents/skills/mine/SKILL.md').inactive).toEqual(off)
    expect(at('codex', 'work/AGENTS.md').inactive).toEqual(off)

    // Личный одноимённый больше не работает - и проектного не перекрывает.
    expect(at('claude', 'work/app/.claude/skills/same/SKILL.md').inactive).toBeNull()
    expect(at('claude', 'work/app/CLAUDE.md').inactive).toBeNull()

    for (const provider of ['claude', 'codex'] as const) {
      expect(at(provider, 'data/ide-skills/.claude/skills/canvas/SKILL.md')).toMatchObject({
        level: 'ide',
        inactive: null,
      })
    }
  })

  it('предел инструкций Codex - без личных настроек: 32 КБ, и длиннее - видно', async () => {
    const at = await scan({ approvedHooks: new Set() })

    expect(at('codex', 'work/app/AGENTS.md')).toMatchObject({
      inactive: null,
      notes: [{ type: 'over-limit', limit: 32 * 1024 }],
    })
    expect((await scan(null))('codex', 'work/app/AGENTS.md').notes).toEqual([])
  })

  it('хук Codex работает, когда его одобрили', async () => {
    const file = 'work/app/.codex/hooks.json'
    const key = `${join(dir, file)}:stop:0:0`

    expect((await scan({ approvedHooks: new Set() }))('codex', file).inactive).toEqual({
      reason: 'untrusted',
    })
    expect((await scan({ approvedHooks: new Set([key]) }))('codex', file).inactive).toBeNull()
  })

  it('провайдер, который без личного слоя не умеет, выключен целиком', async () => {
    expect(
      (await scan({ approvedHooks: new Set() }))('kimi', 'work/app/AGENTS.md').inactive,
    ).toEqual({ reason: 'provider-off' })
  })

  it('обычный проект - как раньше, скиллы IDE отдельно не показаны', async () => {
    const at = await scan(null)

    expect(at('claude', '.claude/CLAUDE.md').inactive).toBeNull()
    expect(at('claude', 'work/app/.claude/skills/same/SKILL.md').inactive).toEqual({
      reason: 'shadowed',
      by: 'user',
    })
    expect(() => at('claude', 'data/ide-skills/.claude/skills/canvas/SKILL.md')).toThrow()
  })
})
