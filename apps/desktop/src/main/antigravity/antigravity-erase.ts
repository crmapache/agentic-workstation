import { rm, stat, rename, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { dropJsonLines } from '../storage/json-lines'
import { ANTIGRAVITY_PLACES } from '../statistics/antigravity/antigravity-journal'

/** id разговора `agy` - UUID: из него строятся пути, «..» не пройдёт. */
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Сколько ждать, пока `agy` отпустит свою базу сводок. */
const BUSY_MS = 3000

/** Кэш `agy` с именем и началом первого сообщения разговора: `{ conversations: { id: … } }`. */
const dropFromMetadata = async (file: string, sessionId: string): Promise<void> => {
  const text = await readFile(file, 'utf8').catch(() => null)

  if (text === null || !text.includes(sessionId)) return

  const cache = JSON.parse(text) as { conversations?: Record<string, unknown> }

  if (!cache.conversations || !(sessionId in cache.conversations)) return

  const { [sessionId]: _gone, ...conversations } = cache.conversations
  const temporary = `${file}.aw-erase.tmp`

  await writeFile(temporary, JSON.stringify({ ...cache, conversations }), {
    encoding: 'utf8',
    mode: (await stat(file)).mode & 0o777,
  })
  await rename(temporary, file)
}

/** Строка разговора в базе сводок `agy` (имя, начало, сводка); нет базы или таблицы - нечего. */
const dropFromSummaries = async (file: string, sessionId: string): Promise<void> => {
  if (!(await stat(file).catch(() => null))) return

  const db = new DatabaseSync(file)

  try {
    db.exec(`PRAGMA busy_timeout = ${BUSY_MS}`)

    const table = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get('conversation_summaries')

    if (table) {
      db.prepare('DELETE FROM conversation_summaries WHERE conversation_id = ?').run(sessionId)
    }
  } finally {
    db.close()
  }
}

/**
 * Стереть разговор `agy` из его папки IDE (`--gemini-dir`, ADR 0155): удалять по ACP он не
 * умеет. Сам разговор (conversations/<id>.db), его мозг (brain/<id>: журнал, шаги, вложения),
 * пометки (annotations), имя и начало первого сообщения в кэше и в базе сводок, и строка папки
 * разговора, которую пишет сама IDE (aw-places.jsonl). Не вышло - бросает.
 */
export const forgetAntigravitySession = async (
  geminiDir: string,
  sessionId: string,
): Promise<void> => {
  if (!SESSION_ID.test(sessionId)) throw new Error(`agy: непохожий id разговора ${sessionId}`)

  const data = join(geminiDir, 'antigravity-cli')

  await Promise.all([
    ...['', '-shm', '-wal'].map((suffix) =>
      rm(join(data, 'conversations', `${sessionId}.db${suffix}`), { force: true }),
    ),
    rm(join(data, 'brain', sessionId), { recursive: true, force: true }),
    rm(join(data, 'annotations', `${sessionId}.pbtxt`), { force: true }),
    dropFromMetadata(join(data, 'cache', 'conversation_metadata.json'), sessionId),
    dropFromSummaries(join(data, 'conversation_summaries.db'), sessionId),
  ])

  const places = await dropJsonLines(
    join(geminiDir, ANTIGRAVITY_PLACES),
    sessionId,
    (entry) => entry['sessionId'] === sessionId,
  )

  if (!places) throw new Error(`agy: строка папки разговора ${sessionId} осталась`)
}
