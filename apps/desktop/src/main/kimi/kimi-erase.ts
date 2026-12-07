import { rm, readFile } from 'node:fs/promises'
import { join, basename, relative, isAbsolute } from 'node:path'

import { dropJsonLines } from '../storage/json-lines'

/** Индекс сессий Kimi в его папке: строка на сессию с её папкой и папкой проекта. */
const INDEX_FILE = 'session_index.jsonl'

/** id сессии Kimi - `session_<uuid>`; только буквы, цифры и дефис: путь из него «..» не уведёт. */
const SESSION_ID = /^session_[A-Za-z0-9-]{1,100}$/

/** Папки сессии из всех строк индекса - только те, что лежат в sessions/ папки Kimi и носят её id. */
const sessionDirs = (index: string, home: string, sessionId: string): string[] =>
  index.split('\n').flatMap((line) => {
    if (!line.includes(sessionId)) return []

    try {
      const entry = JSON.parse(line) as Record<string, unknown>
      const dir = entry['sessionDir']

      if (entry['sessionId'] !== sessionId || typeof dir !== 'string') return []

      const inside = relative(join(home, 'sessions'), dir)

      return !inside.startsWith('..') && !isAbsolute(inside) && basename(dir) === sessionId
        ? [dir]
        : []
    } catch {
      return []
    }
  })

/**
 * Что Kimi Code 2.7 оставляет о сессии (ADR 0155, проверено): `session/delete` стирает папку
 * сессии и дописывает в индекс строку `deleted`, а прежняя строка - с папкой сессии и папкой
 * проекта - остаётся. Из индекса уходят все строки сессии; папка, если агент её не стёр, -
 * тоже. Не вышло - бросает.
 */
export const forgetKimiSession = async (home: string, sessionId: string): Promise<void> => {
  if (!SESSION_ID.test(sessionId)) throw new Error(`Kimi: непохожий id сессии ${sessionId}`)

  const index = join(home, INDEX_FILE)
  const dirs = sessionDirs(await readFile(index, 'utf8').catch(() => ''), home, sessionId)

  await Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true })))

  if (!(await dropJsonLines(index, sessionId, (entry) => entry['sessionId'] === sessionId))) {
    throw new Error(`Kimi: строки сессии ${sessionId} остались в индексе`)
  }
}
