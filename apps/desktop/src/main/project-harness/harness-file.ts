import { createHash } from 'node:crypto'
import { stat, chmod, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { HarnessDiffRow } from '@shared/project-harness'
import { HARNESS_FILE } from '@shared/project-harness'

import { lineDiff } from '../agents/changes/line-diff'

const WRITE_BITS = 0o222
const OWNER_WRITE = 0o200

export const harnessFilePath = (root: string): string => join(root, HARNESS_FILE)

export const hashOfBytes = (bytes: Buffer): string =>
  createHash('sha256').update(bytes).digest('hex')

/** HARNESS.md проекта: текст и отпечаток; файла нет - null. */
export const readHarnessFile = async (
  root: string,
): Promise<{ text: string; hash: string } | null> => {
  const bytes = await readFile(harnessFilePath(root)).catch(() => null)

  return bytes && { text: bytes.toString('utf8'), hash: hashOfBytes(bytes) }
}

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

const ROW_KINDS: Record<string, HarnessDiffRow['kind']> = { '+': 'add', '-': 'del', ' ': 'same' }

/** Разница с подтверждённой версией: правки с тремя строками вокруг, между ними - пропуск. */
export const harnessDiff = (approved: string, current: string): HarnessDiffRow[] =>
  (lineDiff(approved, current, Infinity) ?? []).flatMap((hunk, index) => {
    const rows: HarnessDiffRow[] = index ? [{ kind: 'gap', line: hunk.newStart, text: '' }] : []
    let line = hunk.newStart

    for (const said of hunk.lines) {
      const kind = ROW_KINDS[said.charAt(0)]

      // Пометка «нет перевода строки в конце файла» - не строка файла.
      if (!kind) continue

      rows.push({ kind, line, text: said.slice(1) })
      if (kind !== 'del') line += 1
    }

    return rows
  })
