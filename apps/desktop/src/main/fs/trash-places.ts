import { execFile } from 'node:child_process'
import { lstat, mkdir, rename, unlink } from 'node:fs/promises'
import { dirname, basename } from 'node:path'
import { promisify } from 'node:util'

import type { FileOpCode } from '@shared/file-ops'

import { IS_MAC, IS_WINDOWS } from '../platform'
import { macTrash } from './mac-trash'
import { infoFileOf, findInRecycleBin } from './recycle-bin'

const run = promisify(execFile)

/** Сколько ждать Finder, пока он вернёт из Корзины: папка на тысячи файлов - не мгновенно. */
const FINDER_TIMEOUT_MS = 60_000

/**
 * Корзина системы с местом убранного - для отмены удаления (ADR 0189). place null - система не
 * сказала, куда положила (Linux, диск Windows без корзины): убрано, но вернуть отменой нельзя.
 */
export type TrashPlaces = {
  trash: (absolute: string) => Promise<string | null>
  /** Вернуть из корзины на прежнее место; отказ - кодом причины для окна. */
  restore: (place: string, absolute: string) => Promise<FileOpCode | null>
}

const exists = (path: string) =>
  lstat(path).then(
    () => true,
    () => false,
  )

const codeOf = (error: unknown) =>
  error instanceof Error && 'code' in error ? error.code : undefined

const isDenied = (error: unknown) => codeOf(error) === 'EPERM' || codeOf(error) === 'EACCES'

const isMissing = (error: unknown) => codeOf(error) === 'ENOENT' || codeOf(error) === 'ENOTDIR'

/**
 * Finder возвращает из Корзины, когда самой IDE macOS туда не пускает (нет «Полного доступа к
 * диску»). Первый раз система спросит, можно ли IDE управлять Finder
 * (NSAppleEventsUsageDescription в electron-builder.yml). Пути - аргументами, а не в текст
 * скрипта: кавычка в имени файла не сломает и не подменит его.
 */
const SCRIPT = [
  'on run argv',
  'set trashed to (POSIX file (item 1 of argv)) as alias',
  'set target to (POSIX file (item 2 of argv)) as alias',
  'tell application "Finder"',
  'set moved to move trashed to target',
  'if name of moved is not (item 3 of argv) then set name of moved to (item 3 of argv)',
  'end tell',
  'end run',
]

const finderPutBack = async (place: string, absolute: string): Promise<FileOpCode | null> => {
  try {
    await run(
      'osascript',
      [...SCRIPT.flatMap((line) => ['-e', line]), place, dirname(absolute), basename(absolute)],
      { timeout: FINDER_TIMEOUT_MS },
    )

    return null
  } catch (error) {
    console.warn('[files] Finder не вернул из Корзины:', error)

    return 'trashLocked'
  }
}

/**
 * Места убранного по системам: мак - NSFileManager отвечает сам, Windows - ищем в своей корзине
 * диска, остальные - без места. trashItem - shell.trashItem Electron: запасной путь мака и
 * основной путь Windows.
 */
export const createTrashPlaces = (trashItem: (absolute: string) => Promise<void>): TrashPlaces => ({
  trash: async (absolute) => {
    if (IS_MAC) {
      try {
        return macTrash(absolute)
      } catch (error) {
        console.warn('[files] NSFileManager не убрал, убираем через Electron:', error)
      }
    }

    const since = Date.now()

    await trashItem(absolute)

    return IS_WINDOWS ? findInRecycleBin(absolute, since) : null
  },
  restore: async (place, absolute) => {
    // Без «Полного доступа к диску» macOS отказывает и в lstat внутри Корзины: это не «нет там»,
    // а повод попросить Finder - перенос ниже получит тот же отказ.
    if ((await lstat(place).catch((error: unknown) => (isMissing(error) ? null : true))) === null) {
      return 'notInTrash'
    }
    if (await exists(absolute)) return 'exists'

    await mkdir(dirname(absolute), { recursive: true })

    try {
      await rename(place, absolute)
    } catch (error) {
      if (IS_MAC && isDenied(error)) return finderPutBack(place, absolute)

      console.warn('[files] не вернулось из корзины:', error)

      return 'failed'
    }

    // Запись Корзины Windows о возвращённом - прочь, иначе Проводник показывал бы пустышку.
    if (IS_WINDOWS) await unlink(infoFileOf(place)).catch(() => undefined)

    return null
  },
})
