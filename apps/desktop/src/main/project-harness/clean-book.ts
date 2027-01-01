import { stat } from 'node:fs/promises'

import { isRecord } from '@shared/records'

import type { JsonFile } from '../storage/json-file'

/** Сколько журналов помнить: забытый очистится ещё раз, это не потеря. */
const BOOK_MAX = 2000

type Mark = { size: number; at: number }

export type StoredCleanBook = { journals: Record<string, Mark> }

const marksOf = (value: unknown): [string, Mark][] =>
  isRecord(value) && isRecord(value['journals'])
    ? Object.entries(value['journals']).flatMap(([file, mark]): [string, Mark][] =>
        isRecord(mark) && typeof mark['size'] === 'number' && typeof mark['at'] === 'number'
          ? [[file, { size: mark['size'], at: mark['at'] }]]
          : [],
      )
    : []

const markOf = async (file: string): Promise<Mark | null> => {
  const info = await stat(file).catch(() => null)

  return info && { size: info.size, at: Math.round(info.mtimeMs) }
}

/**
 * Какие журналы разговоров уже без личного (ADR 0319): очищены или целиком написаны процессом без
 * личного слоя. Отметка - размер и время файла: дописал кто-то ещё (тот же разговор продолжили в
 * терминале) - отметка не сходится, и журнал очищается снова.
 */
export class CleanBook {
  private constructor(
    private readonly file: JsonFile<StoredCleanBook>,
    private readonly marks: Map<string, Mark>,
  ) {}

  static async load(file: JsonFile<StoredCleanBook>): Promise<CleanBook> {
    return new CleanBook(file, new Map(marksOf(await file.read())))
  }

  async isClean(journal: string): Promise<boolean> {
    const known = this.marks.get(journal)
    const now = known && (await markOf(journal))

    return Boolean(known && now && known.size === now.size && known.at === now.at)
  }

  /** Журнал сейчас чист: его только что очистили или дописал процесс без личного слоя. */
  async note(journal: string): Promise<void> {
    const mark = await markOf(journal)

    if (!mark) return

    this.marks.delete(journal)
    this.marks.set(journal, mark)

    for (const oldest of this.marks.keys()) {
      if (this.marks.size <= BOOK_MAX) break

      this.marks.delete(oldest)
    }

    await this.file
      .write({ journals: Object.fromEntries(this.marks) })
      .catch((error: unknown) => console.warn('[project-harness] книга журналов:', error))
  }
}
