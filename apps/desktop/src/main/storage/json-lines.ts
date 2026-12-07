import { randomUUID } from 'node:crypto'
import { rm, stat, rename, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, dirname, basename } from 'node:path'

/** Сколько раз переписать журнал, если его дописали, пока мы писали копию. */
const ATTEMPTS = 5

type JsonRecord = Record<string, unknown>

const recordOf = (line: string): JsonRecord | null => {
  try {
    const value: unknown = JSON.parse(line)

    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as JsonRecord)
      : null
  } catch {
    return null
  }
}

/**
 * Убрать из общего журнала JSONL чужой программы (история промптов CLI, индекс сессий) строки,
 * для которых matches - да. needle - строка, без которой строка журнала точно не подходит: по
 * ней журнал в сотни мегабайт не разбирается целиком. Журнал пишут и другие процессы (CLI
 * дописывает строку в конец), поэтому новый файл встаёт на место старого переименованием, и
 * только если старый не вырос, пока писалась копия: иначе чужая строка пропала бы - тогда
 * всё заново. Ссылка (общий журнал аккаунта Codex) не подменяется файлом: пишется то, на что
 * она указывает. Ответ - true, если подходящих строк в журнале больше нет (или его нет вовсе).
 */
export const dropJsonLines = async (
  path: string,
  needle: string,
  matches: (record: JsonRecord) => boolean,
): Promise<boolean> => {
  const file = await realpath(path).catch(() => null)

  if (!file) return true

  try {
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const before = await stat(file)
      const text = await readFile(file, 'utf8')

      if (!text.includes(needle)) return true

      const lines = text.split('\n')
      const kept = lines.filter((line) => {
        if (!line.includes(needle)) return true

        const record = recordOf(line)

        return record === null || !matches(record)
      })

      if (kept.length === lines.length) return true

      const temporary = join(dirname(file), `.${basename(file)}.${randomUUID()}.tmp`)

      await writeFile(temporary, kept.join('\n'), { encoding: 'utf8', mode: before.mode & 0o777 })

      const after = await stat(file)

      if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) {
        await rm(temporary, { force: true })

        continue
      }

      await rename(temporary, file)

      return true
    }
  } catch (error) {
    console.warn('[erase] журнал не переписан:', file, error)

    return false
  }

  console.warn('[erase] журнал всё время дописывают, строки остались:', file)

  return false
}
