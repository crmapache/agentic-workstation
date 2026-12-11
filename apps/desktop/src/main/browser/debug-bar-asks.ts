import { JsonFile } from '../storage/json-file'

/**
 * Перезапуск браузера, как его видят все IDE этого человека (ADR 0180). asked - главному
 * процессу браузера уже послан сигнал выхода: Chrome ловит его один раз за жизнь процесса
 * (shutdown_signal_handlers_posix.cc), второй сигнал убил бы его на месте, без «Покинуть сайт?».
 * owner - процесс, который ждёт выхода, чтобы запустить браузер снова (IDE или её помощник после
 * выхода IDE), null - никто не ждёт.
 */
export type QuitAsk = { asked: boolean; owner: number | null; at: number }

/** Хранилище перезапусков по ключу процесса браузера (номер и время старта). */
export type QuitAsks = {
  get: (key: string) => Promise<QuitAsk | null>
  put: (key: string, ask: QuitAsk) => Promise<void>
  remove: (key: string) => Promise<void>
}

/** Записи старше суток - про процессы, которых давно нет: файл их не копит. */
const KEEP_MS = 24 * 60 * 60_000

type Stored = Record<string, QuitAsk>

const isAsk = (value: unknown): value is QuitAsk => {
  if (typeof value !== 'object' || value === null) return false

  const { asked, owner, at } = value as Record<string, unknown>

  return (
    typeof asked === 'boolean' &&
    (owner === null || typeof owner === 'number') &&
    typeof at === 'number'
  )
}

/**
 * Перезапуски в общем файле папки ~/.agentic-workstation: его читают и dev, и установленная
 * IDE, и после перезапуска IDE он помнит, что сигнал уже ушёл. Битый файл - как пустой.
 */
export const fileQuitAsks = (path: string, now: () => number = Date.now): QuitAsks => {
  const file = new JsonFile<Stored>(path, { mode: 0o600 })
  const load = async (): Promise<Stored> => {
    const value = await file.read()

    if (typeof value !== 'object' || value === null) return {}

    return Object.fromEntries(
      Object.entries(value).filter(
        (entry): entry is [string, QuitAsk] => isAsk(entry[1]) && now() - entry[1].at < KEEP_MS,
      ),
    )
  }

  return {
    get: async (key) => (await load())[key] ?? null,
    put: async (key, ask) => file.write({ ...(await load()), [key]: ask }),
    remove: async (key) => {
      const { [key]: _gone, ...rest } = await load()

      await file.write(rest)
    },
  }
}
