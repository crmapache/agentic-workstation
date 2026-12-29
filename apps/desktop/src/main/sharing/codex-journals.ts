import { readdir } from 'node:fs/promises'
import { join } from 'node:path'

/** Метод строки с куском журнала Codex: у настоящего протокола такого нет. */
export const CODEX_JOURNAL = 'aw/journal'

export const THREAD_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

const NAME = /^sessions\/\d{4}\/\d{2}\/\d{2}\/rollout-[\w-]+\.jsonl$/

/**
 * Имя журнала внутри папки Codex приходит с другого компьютера: только обычное место журналов и
 * только этого потока.
 */
export const isJournalName = (name: unknown, threadId: string): name is string =>
  typeof name === 'string' && NAME.test(name) && name.endsWith(`-${threadId}.jsonl`)

/** Журнал потока в папке Codex, от её корня; нет - null. Папки - по дням, свежие первыми. */
export const findJournal = async (home: string, threadId: string): Promise<string | null> => {
  const folders = async (path: string) =>
    (await readdir(join(home, path)).catch(() => [])).sort().reverse()

  for (const year of await folders('sessions')) {
    for (const month of await folders(join('sessions', year))) {
      for (const day of await folders(join('sessions', year, month))) {
        const name = (await folders(join('sessions', year, month, day))).find((file) =>
          file.endsWith(`-${threadId}.jsonl`),
        )

        if (name) return ['sessions', year, month, day, name].join('/')
      }
    }
  }

  return null
}
