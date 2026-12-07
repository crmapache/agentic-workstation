import { rm, readdir } from 'node:fs/promises'
import { join } from 'node:path'

import { dropJsonLines } from '../../storage/json-lines'
import { claudeHome, findTranscript, transcriptDirs } from './transcript-paths'

/** id сессии Claude - UUID: из него строятся пути, «..» не пройдёт. */
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Файлы папки, чьё имя подходит (todos/<id>-agent-…, plans/…-of-<id>.md); нет папки - пусто. */
const namesIn = async (dir: string, fits: (name: string) => boolean): Promise<string[]> =>
  (await readdir(dir).catch(() => [] as string[])).filter(fits).map((name) => join(dir, name))

/**
 * Всё, что CLI 2.1.3xx пишет о сессии в свою папку (CLAUDE_CONFIG_DIR или ~/.claude), - прочь:
 * транскрипт и папка рядом (разговоры субагентов и флотов, большие ответы инструментов) в
 * папках проекта, копии файлов для отката (file-history), список задач (tasks, у старых CLI -
 * todos), окружение (session-env), журнал отладки (debug), план (plans/…-of-<id>.md) и строки
 * сессии в истории промптов (history.jsonl). Общее у сессий (снимки оболочки, кэш вставок)
 * не трогается. Ответ - стёрто ли всё; не стёрлось - в журнал.
 */
export const eraseClaudeSession = async (
  projectPath: string,
  sessionId: string,
): Promise<boolean> => {
  if (!SESSION_ID.test(sessionId)) {
    console.warn('[claude] сессия с непохожим id не удалена:', sessionId)

    return false
  }

  const home = await claudeHome()
  const targets = [
    ...(await transcriptDirs(projectPath)).flatMap((dir) => [
      join(dir, `${sessionId}.jsonl`),
      join(dir, sessionId),
    ]),
    join(home, 'file-history', sessionId),
    join(home, 'tasks', sessionId),
    join(home, 'session-env', sessionId),
    join(home, 'debug', `${sessionId}.txt`),
    ...(await namesIn(join(home, 'todos'), (name) => name.startsWith(`${sessionId}-`))),
    ...(await namesIn(join(home, 'plans'), (name) => name.endsWith(`-of-${sessionId}.md`))),
  ]
  const removed = await Promise.all(
    targets.map((target) =>
      rm(target, { recursive: true, force: true }).then(
        () => true,
        (error: unknown) => {
          console.warn('[claude] не удалилось:', target, error)

          return false
        },
      ),
    ),
  )
  const prompts = await dropJsonLines(
    join(home, 'history.jsonl'),
    sessionId,
    (record) => record['sessionId'] === sessionId,
  )

  return (
    removed.every(Boolean) && prompts && (await findTranscript(projectPath, sessionId)) === null
  )
}
