import { constants } from 'node:fs'
import type { FileHandle } from 'node:fs/promises'
import { open, stat, realpath } from 'node:fs/promises'

import type { FileFailure, FileVersion } from '@shared/fs'

import { outsidePath } from './path-location'
import { resolveInsideRoot } from './project-paths'
import { MISSING_CODES } from './text-file.constants'
import { errorCode, failureOf, versionOf, relativeInside } from './text-file.utils'

/**
 * Какой двоичный файл вкладка или просмотр берут с диска: тип по расширению пути (null - не
 * этот вид файла) и потолок размера. Картинка и PDF - два таких вида с одной дорогой к диску.
 */
export type BinaryKind = { typeOf: (path: string) => string | null; limit: number }

/**
 * Двоичный файл, как его прочитал главный процесс: байты с типом, размером, версией и
 * настоящим путём от корня (если файл - ссылка внутри проекта), или почему байтов нет.
 * wrongType - файл не того вида ни по имени, ни по настоящему файлу.
 */
export type BinaryRead =
  | {
      kind: 'bytes'
      bytes: Buffer
      type: string
      size: number
      version: FileVersion
      realPath: string | null
    }
  | { kind: 'unchanged' }
  | { kind: 'missing' }
  | { kind: 'wrongType' }
  | { kind: 'tooLarge'; size: number; limit: number }
  | { kind: 'failed'; reason: FileFailure }

const MISSING: BinaryRead = { kind: 'missing' }

/**
 * Байты файла, но не больше, чем его размер при открытии: файл, который растёт прямо
 * сейчас (скриншот ещё пишется), не прочитается мимо потолка. null - он вырос за чтение.
 */
const readExactly = async (handle: FileHandle, size: number): Promise<Buffer | null> => {
  const buffer = Buffer.alloc(size + 1)
  let total = 0

  while (total < buffer.length) {
    const { bytesRead } = await handle.read(buffer, total, buffer.length - total, total)

    if (bytesRead === 0) break

    total += bytesRead
  }

  return total > size ? null : buffer.subarray(0, total)
}

const readOpened = async (
  handle: FileHandle,
  type: string,
  limit: number,
  known: FileVersion | null,
  realPath: string | null,
): Promise<BinaryRead> => {
  const info = await handle.stat({ bigint: true })
  const size = Number(info.size)

  if (!info.isFile()) return MISSING
  if (size > limit) return { kind: 'tooLarge', size, limit }

  const version = versionOf(info)

  if (known !== null && version === known) return { kind: 'unchanged' }

  const bytes = await readExactly(handle, size)

  // Вырос за чтение - следующее событие диска прочитает его заново, уже целиком.
  if (!bytes) return { kind: 'failed', reason: 'unknown' }

  return { kind: 'bytes', bytes, type, size, version, realPath }
}

/**
 * Прочитать файл по настоящему пути: вид - по расширению настоящего файла и названного
 * (`logo.png`, ведущий ссылкой на `.env`, не картинка). Открытие - без ожидания: канал FIFO с
 * именем картинки не займёт поток главного процесса.
 */
const readReal = async (
  realFile: string,
  namedPath: string,
  known: FileVersion | null,
  realPath: string | null,
  { typeOf, limit }: BinaryKind,
): Promise<BinaryRead> => {
  const type = typeOf(realFile)

  if (!type || !typeOf(namedPath)) return { kind: 'wrongType' }

  const handle = await open(realFile, constants.O_RDONLY | constants.O_NONBLOCK)

  try {
    return await readOpened(handle, type, limit, known, realPath)
  } finally {
    await handle.close()
  }
}

/** Ошибка чтения - видом: файла нет или причина, которую окно скажет словами. */
const failedRead = (error: unknown, label: string): BinaryRead =>
  MISSING_CODES.has(errorCode(error))
    ? MISSING
    : { kind: 'failed', reason: failureOf(error, label) }

/**
 * Двоичный файл проекта. Путь бывает чужим текстом (картинку просмотру называет файл
 * Markdown из репозитория), поэтому читается только свой вид файла (по расширению настоящего
 * файла и названного), только внутри проекта (и ссылка не уводит за него) и не больше потолка.
 * known - версия, которую окно уже держит: совпала - unchanged, байты не читаются.
 */
export const readProjectBinary = async (
  rootPath: string,
  relativePath: string,
  known: FileVersion | null,
  kind: BinaryKind,
): Promise<BinaryRead> => {
  const absolute = resolveInsideRoot(rootPath, relativePath)

  if (absolute === null) return { kind: 'failed', reason: 'outside' }

  try {
    const [realRoot, realFile] = await Promise.all([realpath(rootPath), realpath(absolute)])
    const realRelative = relativeInside(realRoot, realFile)

    if (realRelative === null) return { kind: 'failed', reason: 'outside' }

    return await readReal(
      realFile,
      relativePath,
      known,
      realRelative === relativePath ? null : realRelative,
      kind,
    )
  } catch (error) {
    return failedRead(error, relativePath)
  }
}

/**
 * Двоичный файл вне проекта - вкладкой по ссылке из ленты (ADR 0027). Путь проверяется
 * заново (outsidePath); дальше - те же проверки, что у файла проекта: свой вид и потолок.
 */
export const readOutsideBinary = async (
  path: string,
  known: FileVersion | null,
  kind: BinaryKind,
): Promise<BinaryRead> => {
  const absolute = outsidePath(path)

  if (absolute === null) return { kind: 'failed', reason: 'outside' }

  try {
    return await readReal(await realpath(absolute), absolute, known, null, kind)
  } catch (error) {
    return failedRead(error, path)
  }
}

/**
 * Файл вне проекта влезет во вкладку: обычный файл не больше потолка. Большой честнее отдать
 * его программе, чем показать «велик».
 */
export const fitsTab = async (absolute: string, limit: number): Promise<boolean> => {
  try {
    const info = await stat(absolute)

    return info.isFile() && info.size <= limit
  } catch {
    return false
  }
}
