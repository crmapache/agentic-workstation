import type { FileHandle } from 'node:fs/promises'

import { FILE_PART_BYTES } from '@agentic-workstation/cloud-protocol/api'

/** Как файл книги режется на части облака (ADR 0236). */

/** Сколько частей у файла; пустой - одна пустая часть. */
export const partCountOf = (size: number): number => Math.max(1, Math.ceil(size / FILE_PART_BYTES))

/** id частей файла: `<id>.<номер>`. */
export const partIdsOf = (fileId: string, size: number): string[] =>
  Array.from({ length: partCountOf(size) }, (_, index) => `${fileId}.${index}`)

/** Файл здесь короче своей записи (его подменили или обрезали): такую часть не шлём. */
export class ShortFile extends Error {}

/**
 * Часть файла ровно по записи: не больше FILE_PART_BYTES и не дальше size - файл, дописанный после
 * того, как его приложили, не унесёт лишних байтов, и длина на другой машине сойдётся с записью.
 */
export const readPart = async (handle: FileHandle, size: number, index: number) => {
  const offset = index * FILE_PART_BYTES
  const length = Math.max(0, Math.min(FILE_PART_BYTES, size - offset))
  const buffer = Buffer.alloc(length)
  const { bytesRead } = length > 0 ? await handle.read(buffer, 0, length, offset) : { bytesRead: 0 }

  if (bytesRead < length) throw new ShortFile(`${bytesRead} of ${length}`)

  return buffer
}
