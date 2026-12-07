import { rm, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { ANTIGRAVITY_PLACES } from '../statistics/antigravity/antigravity-journal'
import { forgetAntigravitySession } from './antigravity-erase'

const ID = '83925f90-eeb8-4bb2-8979-1dc1939614c4'
const OTHER = '9cd4d20e-4f5b-4ce5-8a52-eafcc5c36895'

let gemini = ''

const data = (...parts: string[]) => join(gemini, 'antigravity-cli', ...parts)

beforeEach(async () => {
  gemini = await mkdtemp(join(tmpdir(), 'aw-agy-erase-'))

  for (const dir of ['conversations', 'annotations', 'cache']) {
    await mkdir(data(dir), { recursive: true })
  }
})

afterEach(async () => {
  await rm(gemini, { recursive: true, force: true })
})

describe('удаление разговора Antigravity', () => {
  it('уходит всё о разговоре, чужие разговоры стоят', async () => {
    for (const id of [ID, OTHER]) {
      await writeFile(data('conversations', `${id}.db`), 'db')
      await writeFile(data('annotations', `${id}.pbtxt`), 'note')
      await mkdir(data('brain', id, 'steps'), { recursive: true })
    }

    await writeFile(data('conversations', `${ID}.db-wal`), 'wal')
    await writeFile(
      data('cache', 'conversation_metadata.json'),
      JSON.stringify({ conversations: { [ID]: { Title: 'Secret' }, [OTHER]: { Title: 'Keep' } } }),
    )

    const db = new DatabaseSync(data('conversation_summaries.db'))

    db.exec('CREATE TABLE conversation_summaries (conversation_id text PRIMARY KEY, title text)')
    db.prepare('INSERT INTO conversation_summaries VALUES (?, ?), (?, ?)').run(
      ID,
      'Secret',
      OTHER,
      'Keep',
    )
    db.close()
    await writeFile(
      join(gemini, ANTIGRAVITY_PLACES),
      `${JSON.stringify({ sessionId: ID, cwd: '/p' })}\n${JSON.stringify({ sessionId: OTHER, cwd: '/q' })}\n`,
    )

    await forgetAntigravitySession(gemini, ID)

    expect(await readdir(data('conversations'))).toEqual([`${OTHER}.db`])
    expect(await readdir(data('annotations'))).toEqual([`${OTHER}.pbtxt`])
    expect(await readdir(data('brain'))).toEqual([OTHER])
    expect(JSON.parse(await readFile(data('cache', 'conversation_metadata.json'), 'utf8'))).toEqual(
      {
        conversations: { [OTHER]: { Title: 'Keep' } },
      },
    )

    const after = new DatabaseSync(data('conversation_summaries.db'))

    expect(after.prepare('SELECT conversation_id FROM conversation_summaries').all()).toEqual([
      { conversation_id: OTHER },
    ])
    after.close()
    expect(await readFile(join(gemini, ANTIGRAVITY_PLACES), 'utf8')).toBe(
      `${JSON.stringify({ sessionId: OTHER, cwd: '/q' })}\n`,
    )
  })

  it('папка пустая (агент ещё ничего не писал) - удалять нечего, это не сбой', async () => {
    await expect(forgetAntigravitySession(gemini, ID)).resolves.toBeUndefined()
  })

  it('непохожий id - отказ', async () => {
    await expect(forgetAntigravitySession(gemini, '../brain')).rejects.toThrow()
  })
})
