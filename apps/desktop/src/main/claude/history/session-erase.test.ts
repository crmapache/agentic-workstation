import { rm, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { eraseClaudeSession } from './session-erase'
import { projectSlug } from './transcript-paths'

const env = vi.hoisted(() => ({ home: '' }))

vi.mock('../../process/shell-env', () => ({
  loginShellEnv: () => Promise.resolve({ CLAUDE_CONFIG_DIR: env.home }),
}))

const ID = '0b6f1c1e-1f0a-4c8e-9a51-6f3c2d7e8a90'
const OTHER = '5d1e2f3a-4b5c-4d6e-8f70-819203a4b5c6'

let root = ''
let project = ''

const put = async (path: string, text = 'x') => {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, text)
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'aw-claude-erase-'))
  env.home = join(root, 'claude')
  project = join(root, 'project')
  await mkdir(project)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('удаление сессии Claude Code с диска', () => {
  it('уходит всё, что CLI написал о сессии, чужие сессии стоят', async () => {
    const transcripts = join(env.home, 'projects', projectSlug(project))

    for (const id of [ID, OTHER]) {
      await put(join(transcripts, `${id}.jsonl`))
      await put(join(transcripts, id, 'subagents', 'agent-1.jsonl'))
      await put(join(env.home, 'file-history', id, 'a@v1'))
      await put(join(env.home, 'tasks', id, '1.json'))
      await put(join(env.home, 'session-env', id, 'env'))
      await put(join(env.home, 'debug', `${id}.txt`))
      await put(join(env.home, 'todos', `${id}-agent-${id}.json`))
      await put(join(env.home, 'plans', `quiet-river-of-${id}.md`))
    }

    await put(join(env.home, 'plans', 'shared-plan.md'))
    await put(
      join(env.home, 'history.jsonl'),
      `${JSON.stringify({ display: 'secret', sessionId: ID })}\n${JSON.stringify({ display: 'keep', sessionId: OTHER })}\n`,
    )

    expect(await eraseClaudeSession(project, ID)).toBe(true)

    expect(await readdir(transcripts)).toEqual([OTHER, `${OTHER}.jsonl`].sort())
    expect(await readdir(join(env.home, 'file-history'))).toEqual([OTHER])
    expect(await readdir(join(env.home, 'tasks'))).toEqual([OTHER])
    expect(await readdir(join(env.home, 'session-env'))).toEqual([OTHER])
    expect(await readdir(join(env.home, 'debug'))).toEqual([`${OTHER}.txt`])
    expect(await readdir(join(env.home, 'todos'))).toEqual([`${OTHER}-agent-${OTHER}.json`])
    expect((await readdir(join(env.home, 'plans'))).sort()).toEqual(
      [`quiet-river-of-${OTHER}.md`, 'shared-plan.md'].sort(),
    )
    expect(await readFile(join(env.home, 'history.jsonl'), 'utf8')).toBe(
      `${JSON.stringify({ display: 'keep', sessionId: OTHER })}\n`,
    )
  })

  it('сессии, которой уже нет, удалять нечего - это не сбой', async () => {
    expect(await eraseClaudeSession(project, ID)).toBe(true)
  })

  it('id не UUID - путь из него не строится', async () => {
    await put(join(env.home, 'tasks', 'keep', '1.json'))

    expect(await eraseClaudeSession(project, '../tasks')).toBe(false)
    expect(await readdir(join(env.home, 'tasks'))).toEqual(['keep'])
  })
})
