import { it, expect, describe } from 'vitest'

import { openStatsDb } from './stats-db'
import { forgetSession } from './stats-forget'

const GONE = '0b6f1c1e-1f0a-4c8e-9a51-6f3c2d7e8a90'
const KEPT = '5d1e2f3a-4b5c-4d6e-8f70-819203a4b5c6'

/** База с двумя разговорами Claude: у каждого журнал, ответ, вызов, ход. */
const seeded = () => {
  const db = openStatsDb(':memory:')

  for (const [index, uuid] of [GONE, KEPT].entries()) {
    const id = index + 1

    db.prepare('INSERT INTO sessions (id, uuid, provider) VALUES (?, ?, ?)').run(id, uuid, 'claude')
    db.prepare('INSERT INTO files (id, path, size, mtime_ms, offset) VALUES (?, ?, 0, 0, 0)').run(
      id,
      `/home/.claude/projects/p/${uuid}.jsonl`,
    )
    db.prepare(
      `INSERT INTO answers (ts, key, file, session, model, input, output, cache_read, cache_write,
         cache_write_1h, fast, cost, subagent) VALUES (?, ?, ?, ?, 'm', 1, 1, 0, 0, 0, 0, 0.1, 0)`,
    ).run(id, id, id, id)
    db.prepare(
      'INSERT INTO tool_calls (ts, key, file, session, tool, skip_edits, subagent) VALUES (?, ?, ?, ?, ?, 0, 0)',
    ).run(id, id, id, id, 'Bash')
    db.prepare(
      'INSERT INTO turns (key, session, started_at, ended_at, work_ms, exact) VALUES (?, ?, 0, 1, 1, 1)',
    ).run(`t${id}`, id)
  }

  return db
}

const count = (db: ReturnType<typeof openStatsDb>, table: string) =>
  (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n

describe('статистика забывает удалённый разговор', () => {
  it('уходят его записи, строка разговора и отметка журнала; чужое остаётся', () => {
    const db = seeded()

    forgetSession(db, 'claude', GONE)

    for (const table of ['sessions', 'files', 'answers', 'tool_calls', 'turns']) {
      expect(count(db, table)).toBe(1)
    }

    expect(db.prepare('SELECT uuid FROM sessions').get()).toEqual({ uuid: KEPT })
    db.close()
  })

  it('разговор другого провайдера с тем же id не трогается', () => {
    const db = seeded()

    forgetSession(db, 'codex', KEPT)

    for (const table of ['sessions', 'files', 'answers']) expect(count(db, table)).toBe(2)
    db.close()
  })
})
