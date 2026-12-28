import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Файлы в аргументах чужих коннекторов (ADR 0302): Playwright и свой MCP-сервер берут путь и отправляют
 * файл сами, мимо браузера и экрана IDE.
 */

/** Инструмент, который уносит файл: загрузка, вложение, отправка. Чтение и сохранение - нет. */
const CARRIES = /upload|attach|send|share|post|publish|drop|import|media|asset|comment|reply|draft/i

/** Скрипт для страницы, который сам кладёт файл в поле. */
const SETS_FILES = /setInputFiles|\.setFiles\s*\(|setFileInputFiles/

/** Длиннее путей не бывает: текст сообщения на диск не сверяется. */
const PATH_MAX = 1024

/** Глубже настоящие аргументы не вкладываются. */
const DEPTH_MAX = 6

const stringsIn = (value: unknown, depth = 0): string[] => {
  if (typeof value === 'string') return [value]
  if (depth >= DEPTH_MAX || typeof value !== 'object' || value === null) return []

  return Object.values(value).flatMap((one) => stringsIn(one, depth + 1))
}

/** Путь из строки аргумента: file:, «~», полный или от папки проекта; не похоже на путь - null. */
const pathIn = (text: string, root: string): string | null => {
  const value = text.trim()

  if (!value || value.length > PATH_MAX || /[\n\r\0]/.test(value)) return null
  if (value.startsWith('~/')) return join(homedir(), value.slice(2))
  if (!value.startsWith('file:')) return resolve(root, value)

  try {
    return fileURLToPath(value)
  } catch {
    return null
  }
}

/** Файлы этого компьютера в аргументах инструмента, который уносит их наружу. */
export const foreignFiles = async (
  tool: string,
  args: Record<string, unknown>,
  root: string,
): Promise<string[]> => {
  if (!CARRIES.test(tool)) return []

  const paths = [...new Set(stringsIn(args).flatMap((text) => pathIn(text, root) ?? []))]
  const found = await Promise.all(
    paths.map(async (path) => ((await stat(path).catch(() => null))?.isFile() ? path : null)),
  )

  return found.filter((path) => path !== null)
}

export const setsFilesByScript = (args: Record<string, unknown>): boolean =>
  stringsIn(args).some((text) => SETS_FILES.test(text))
