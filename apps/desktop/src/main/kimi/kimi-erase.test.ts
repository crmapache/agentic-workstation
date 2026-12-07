import { rm, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { forgetKimiSession } from './kimi-erase'

const ID = 'session_18b94146-e5ac-4a92-a0ba-dc7377b6f98e'
const OTHER = 'session_35563814-7d4a-4650-9f46-241557b2c3cb'

let home = ''

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'aw-kimi-erase-'))
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

const entry = (sessionId: string, dir = join(home, 'sessions', 'wd_p_1', sessionId)) =>
  JSON.stringify({ sessionId, sessionDir: dir, workDir: '/p' })

describe('остатки сессии Kimi', () => {
  it('из индекса уходят все строки сессии, папка - если агент её не стёр', async () => {
    const dir = join(home, 'sessions', 'wd_p_1', ID)

    await mkdir(join(dir, 'agents', 'main'), { recursive: true })
    await writeFile(join(dir, 'agents', 'main', 'wire.jsonl'), 'secret')
    await mkdir(join(home, 'sessions', 'wd_p_1', OTHER), { recursive: true })
    await writeFile(
      join(home, 'session_index.jsonl'),
      [entry(ID), entry(OTHER), JSON.stringify({ sessionId: ID, deleted: true })].join('\n'),
    )

    await forgetKimiSession(home, ID)

    expect(await readdir(join(home, 'sessions', 'wd_p_1'))).toEqual([OTHER])
    expect(await readFile(join(home, 'session_index.jsonl'), 'utf8')).toBe(entry(OTHER))
  })

  it('папка из индекса вне sessions/ Kimi или с чужим именем не удаляется', async () => {
    const outside = join(home, 'project')

    await mkdir(outside)
    await writeFile(join(home, 'session_index.jsonl'), entry(ID, outside))

    await forgetKimiSession(home, ID)

    expect(await readdir(home)).toContain('project')
  })

  it('непохожий id - отказ, ничего не тронуто', async () => {
    await expect(forgetKimiSession(home, '../sessions')).rejects.toThrow()
  })
})
