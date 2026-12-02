import { rm, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { loginShellEnv } from '../../process/shell-env'
import { dropJsonLines } from '../../storage/json-lines'
import type { CodexCatalog } from './codex-catalog'

/** id потока Codex - UUID: из него строятся имена файлов, «..» не пройдёт. */
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Сколько поколений подагентов спускаться: подагент подагента бывает, глубже - нет. */
const DEPTH_MAX = 4

/** Общая папка Codex - та, что видит сам Codex в окружении запуска; у аккаунтов - ссылки на неё. */
const codexHome = async (): Promise<string> => {
  const env = await loginShellEnv()

  return env['CODEX_HOME'] || join(env['HOME'] || homedir(), '.codex')
}

/**
 * Что Codex 0.163 оставляет о потоке после `thread/delete` (проверено на копии папки):
 * строки истории промптов (history.jsonl, поле session_id) и снимки оболочки
 * (shell_snapshots/<id>.<n>.sh).
 */
export const eraseThreadLeftovers = async (home: string, threadId: string): Promise<boolean> => {
  const snapshots = join(home, 'shell_snapshots')
  const names = (await readdir(snapshots).catch(() => [] as string[])).filter((name) =>
    name.startsWith(`${threadId}.`),
  )
  const removed = await Promise.all(
    names.map((name) =>
      rm(join(snapshots, name), { force: true }).then(
        () => true,
        () => false,
      ),
    ),
  )
  const prompts = await dropJsonLines(
    join(home, 'history.jsonl'),
    threadId,
    (record) => record['session_id'] === threadId,
  )

  return removed.every(Boolean) && prompts
}

/** Поток и его подагенты, самые дальние первыми: родитель уходит последним. */
const familyOf = async (
  catalog: Pick<CodexCatalog, 'children'>,
  threadId: string,
  projectPath: string,
  depth = 0,
): Promise<string[]> => {
  const children = depth < DEPTH_MAX ? await catalog.children(threadId, projectPath) : []
  const below = await Promise.all(
    children.map((child) => familyOf(catalog, child, projectPath, depth + 1)),
  )

  return [...below.flat(), threadId]
}

/**
 * Стереть разговор Codex (ADR 0155): поток со всеми подагентами - силами самого Codex, потом то,
 * что он после себя оставляет. true - не осталось ничего.
 */
export const eraseCodexThread = async (
  catalog: Pick<CodexCatalog, 'children' | 'deleteThread'>,
  projectPath: string,
  threadId: string,
): Promise<boolean> => {
  if (!THREAD_ID.test(threadId)) {
    console.warn('[codex] поток с непохожим id не удалён:', threadId)

    return false
  }

  const home = await codexHome()
  let complete = true

  for (const id of await familyOf(catalog, threadId, projectPath)) {
    const deleted = await catalog.deleteThread(id)
    const leftovers = await eraseThreadLeftovers(home, id)

    complete = complete && deleted && leftovers
  }

  return complete
}
