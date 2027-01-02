import { stat, chmod } from 'node:fs/promises'
import { join } from 'node:path'

import { HARNESS_FILE } from '@shared/project-harness'

const WRITE_BITS = 0o222
const OWNER_WRITE = 0o200

const harnessFilePath = (root: string): string => join(root, HARNESS_FILE)

/** Есть ли в проекте HARNESS.md: виду - показать строку файла и открыть его. */
export const hasHarnessFile = (root: string): Promise<boolean> =>
  stat(harnessFilePath(root)).then(
    (info) => info.isFile(),
    () => false,
  )

/**
 * Пометка «только чтение» - от случайной правки ИИ, а не замок: владелец файла снимет её сам.
 * git возвращает обычные права при checkout, поэтому пометка ставится заново на каждом запуске.
 */
export const setHarnessReadOnly = async (root: string, readOnly: boolean): Promise<void> => {
  const file = harnessFilePath(root)
  const info = await stat(file).catch(() => null)

  if (!info?.isFile()) return

  const mode = readOnly ? info.mode & ~WRITE_BITS : info.mode | OWNER_WRITE

  if (mode === info.mode) return

  await chmod(file, mode & 0o777).catch((error: unknown) => {
    console.warn('[project-harness] пометка «только чтение» не встала:', error)
  })
}

/**
 * Пометка перед запуском: у самого проекта и у папки, где пойдёт работа, - у копии (worktree)
 * свой HARNESS.md.
 */
export const guardHarnessFile = async (root: string, cwd: string): Promise<void> => {
  for (const folder of new Set([root, cwd])) await setHarnessReadOnly(folder, true)
}
