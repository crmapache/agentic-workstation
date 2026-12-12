import { createHash } from 'node:crypto'
import { stat, readdir, readFile, realpath } from 'node:fs/promises'
import { join, relative } from 'node:path'

import { FILE_TEXT_MAX, READ_CACHE_MAX, FOLDER_FILES_MAX } from '../harness.constants'

type Cached = { mtimeMs: number; size: number; text: string }

/**
 * Прочитанное по пути, пока файл не менялся (время и размер): слежение сканирует заново на
 * каждую запись соседнего файла, и перечитывать сотни неизменных скиллов незачем.
 */
const cache = new Map<string, Cached>()

/** Текст файла целиком или null: нет, папка, не читается. */
const readWhole = async (file: string): Promise<string | null> => {
  try {
    const info = await stat(file)

    if (!info.isFile()) return null

    const hit = cache.get(file)

    if (hit && hit.mtimeMs === info.mtimeMs && hit.size === info.size) return hit.text

    const text = await readFile(file, 'utf8')

    if (cache.size >= READ_CACHE_MAX) cache.clear()

    cache.set(file, { mtimeMs: info.mtimeMs, size: info.size, text })

    return text
  } catch {
    return null
  }
}

/** Текст файла или null. Больше потолка - обрезается: харнесс - это текст, а не данные. */
export const readText = async (file: string): Promise<string | null> => {
  const text = await readWhole(file)

  return text !== null && text.length > FILE_TEXT_MAX ? text.slice(0, FILE_TEXT_MAX) : text
}

/**
 * JSON-объект из файла, целиком (настройки бывают больше потолка текста: ~/.claude.json); нет
 * файла, битый или не объект - пусто, чужой файл скан не роняет.
 */
export const readJson = async (file: string): Promise<Record<string, unknown>> => {
  const text = await readWhole(file)

  if (text === null) return {}

  try {
    const value: unknown = JSON.parse(text)

    return isRecord(value) ? value : {}
  } catch {
    return {}
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const isFile = (file: string): Promise<boolean> =>
  stat(file).then(
    (info) => info.isFile(),
    () => false,
  )

/** Настоящий путь: ссылки раскрыты. Одинаковый у двух провайдеров - это один файл. */
export const realOf = (file: string): Promise<string> => realpath(file).catch(() => file)

/** Имена папок внутри (и ссылок на папки: мост человека кладёт скиллы ссылками). */
export const folderNames = async (dir: string): Promise<string[]> => {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  const names = await Promise.all(
    entries.map(async (entry) => {
      if (entry.name.startsWith('.')) return null
      if (entry.isDirectory()) return entry.name
      if (!entry.isSymbolicLink()) return null

      const info = await stat(join(dir, entry.name)).catch(() => null)

      return info?.isDirectory() ? entry.name : null
    }),
  )

  return names.filter((name): name is string => name !== null).sort()
}

/**
 * Файлы с этим окончанием в папке и подпапках до глубины: пути от папки. Скрытые мимо, ссылки
 * идут за собой (папки правил и команд человека бывают ссылками).
 */
export const filesIn = async (dir: string, suffix: string, depth = 3): Promise<string[]> => {
  const found: string[] = []
  const walk = async (folder: string, level: number): Promise<void> => {
    const entries = await readdir(folder, { withFileTypes: true }).catch(() => [])

    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith('.') || found.length >= FOLDER_FILES_MAX) continue

      const path = join(folder, entry.name)
      const info = entry.isSymbolicLink() ? await stat(path).catch(() => null) : entry

      if (info?.isDirectory() && level < depth) await walk(path, level + 1)
      else if (info?.isFile() && entry.name.endsWith(suffix)) found.push(relative(dir, path))
    }
  }

  await walk(dir, 0)

  return found
}

/** Путь для подписи: домашняя папка - «~», иначе путь как есть. */
export const tildeOf = (path: string, home: string): string =>
  path === home ? '~' : path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path

/** Отпечаток содержимого: по нему кэш узнаёт, что элемент уже описан. */
export const hashOf = (...parts: readonly string[]): string => {
  const hash = createHash('sha256')

  for (const part of parts) hash.update(part).update('\0')

  return hash.digest('hex').slice(0, 32)
}

/**
 * Отпечаток всей папки скилла: SKILL.md и всё рядом (скрипты, справочники) - правка любого из
 * них меняет смысл скилла. Список файлов - модели, чтобы знала, что у скилла есть.
 */
export const folderFingerprint = async (
  dir: string,
): Promise<{ hash: string; files: string[] }> => {
  const files = await filesIn(dir, '', 4)
  const texts = await Promise.all(files.map((file) => readText(join(dir, file))))

  return { hash: hashOf(...files.flatMap((file, at) => [file, texts[at] ?? ''])), files }
}
