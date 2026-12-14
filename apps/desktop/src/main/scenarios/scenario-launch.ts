import { existsSync } from 'node:fs'
import { join } from 'node:path'

/** Файл транскрипта разговора в одной из папок проекта; null - CLI его ещё не записал. */
export const transcriptIn = (dirs: readonly string[], sessionId: string): string | null => {
  if (!/^[0-9a-f-]{8,64}$/i.test(sessionId)) return null

  for (const dir of dirs) {
    const file = join(dir, `${sessionId}.jsonl`)

    if (existsSync(file)) return file
  }

  return null
}
