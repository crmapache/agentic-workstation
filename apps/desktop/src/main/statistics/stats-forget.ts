import type { DatabaseSync } from 'node:sqlite'

import { inTransaction } from './stats-db'

/** Таблицы записей, которые ссылаются на разговор (sessions.id). */
const SESSION_TABLES = [
  'answers',
  'edits',
  'tool_calls',
  'prompts',
  'permissions',
  'spans',
  'turns',
] as const

/**
 * Забыть разговор провайдера (ADR 0155): его записи всех видов, строку sessions и отметки
 * прочитанных журналов, в пути которых его id (транскрипт и папка субагентов Claude, журнал
 * Codex, папка сессии Kimi). Журналы стёрты раньше, поэтому следующий проход их не вернёт;
 * не стёрся журнал - проход прочтёт его с начала и разговор вернётся честно. Общий журнал
 * многих разговоров (база OpenCode) id в пути не носит и остаётся.
 */
export const forgetSession = (db: DatabaseSync, provider: string, uuid: string): void => {
  if (!uuid) return

  inTransaction(db, () => {
    const row = db
      .prepare('SELECT id FROM sessions WHERE provider = ? AND uuid = ?')
      .get(provider, uuid) as { id: number } | undefined

    if (!row) return

    for (const table of SESSION_TABLES) {
      db.prepare(`DELETE FROM ${table} WHERE session = ?`).run(row.id)
    }

    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.id)
    db.prepare('DELETE FROM files WHERE instr(path, ?) > 0').run(uuid)
  })
}
