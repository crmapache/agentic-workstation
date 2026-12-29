import { stat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'

import { isRecord } from '@shared/records'

/** На чём сошлись две копии журнала: ключ хозяина, размер здесь и у него. */
export type JournalMark = { key: string; size: number; host: number }

const sizeOf = (file: string): Promise<number> =>
  stat(file).then(
    (info) => info.size,
    () => 0,
  )

/**
 * Книга сверки журналов (ADR 0309): разговор переходит между своим аккаунтом и чужими, и по отметке
 * видно, знает ли хозяин его целиком. Размер файла здесь другой - разговор шёл без него, и журнал
 * едет к нему заново.
 */
export class JournalBook {
  constructor(private readonly dir: string) {}

  /** Докуда хозяин этого ключа знает разговор, в байтах у него; не знает или отстал - null. */
  async known(session: string, key: string, file: string): Promise<number | null> {
    const mark = await this.read(session)

    return mark?.key === key && mark.size === (await sizeOf(file)) ? mark.host : null
  }

  async note(session: string, key: string, file: string, host: number): Promise<void> {
    const mark: JournalMark = { key, size: await sizeOf(file), host }

    await mkdir(this.dir, { recursive: true })
    await writeFile(this.fileOf(session), JSON.stringify(mark), { mode: 0o600 })
  }

  /** Длина копии после последней строки от хозяина; разговора на чужом аккаунте не было - null. */
  async sizeOf(session: string): Promise<number | null> {
    return (await this.read(session))?.size ?? null
  }

  private async read(session: string): Promise<JournalMark | null> {
    try {
      const value: unknown = JSON.parse(await readFile(this.fileOf(session), 'utf8'))

      return isRecord(value) &&
        typeof value['key'] === 'string' &&
        typeof value['size'] === 'number' &&
        typeof value['host'] === 'number'
        ? { key: value['key'], size: value['size'], host: value['host'] }
        : null
    } catch {
      return null
    }
  }

  private fileOf(session: string): string {
    return join(this.dir, `${session.replace(/[^\w-]/g, '_')}.json`)
  }
}

export const journalBookOf = (dataDir: string): JournalBook =>
  new JournalBook(join(dataDir, 'sharing', 'journals'))

/** Папка журнала - до первой строки: у нового проекта её ещё нет. */
export const ensureDirOf = (file: string): Promise<unknown> =>
  mkdir(dirname(file), { recursive: true })
