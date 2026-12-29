import type { FileHandle } from 'node:fs/promises'
import { open } from 'node:fs/promises'

/** Кусок за раз: журнал в сотни мегабайт не должен лечь в память одной строкой. */
const CHUNK_BYTES = 1024 * 1024

/** Новые строки журнала словами гостя; to - докуда он теперь прочитан, в байтах у хозяина. */
export type JournalCut = { text: string; to: number }

/**
 * Хвост журнала разговора у хозяина (ADR 0309): что агент дописал с прошлого раза, целыми строками.
 * shape - строка словами гостя; null - гостю её незачем.
 */
export class JournalTail {
  constructor(
    private readonly file: string,
    private from: number,
    private readonly shape: (line: string) => string | null,
  ) {}

  async read(): Promise<JournalCut[]> {
    const handle = await open(this.file, 'r').catch(() => null)

    if (!handle) return []

    const cuts: JournalCut[] = []

    try {
      const { size } = await handle.stat()

      while (this.from < size) {
        const whole = await this.wholeLines(handle, size)

        if (whole.length === 0) break

        this.from += whole.length

        const text = shaped(whole, this.shape)

        if (text) cuts.push({ text, to: this.from })
      }
    } finally {
      await handle.close()
    }

    return cuts
  }

  /** До последнего перевода строки; строка длиннее куска (картинка) дочитывается целиком. */
  private async wholeLines(handle: FileHandle, size: number): Promise<Buffer> {
    const bytes = await this.at(handle, Math.min(CHUNK_BYTES, size - this.from))
    const end = bytes.lastIndexOf(10)

    if (end >= 0) return bytes.subarray(0, end + 1)

    const rest = await this.at(handle, size - this.from)
    const next = rest.indexOf(10)

    return next >= 0 ? rest.subarray(0, next + 1) : Buffer.alloc(0)
  }

  private async at(handle: FileHandle, length: number): Promise<Buffer> {
    const bytes = Buffer.alloc(length)
    const { bytesRead } = await handle.read(bytes, 0, length, this.from)

    return bytes.subarray(0, bytesRead)
  }
}

/** Строки журнала по одной через shape, выброшенные - без следа. */
const shaped = (bytes: Buffer, shape: (line: string) => string | null): string =>
  bytes
    .toString('utf8')
    .split('\n')
    .flatMap((line) => {
      const kept = line === '' ? null : shape(line)

      return kept === null ? [] : [`${kept}\n`]
    })
    .join('')

/** Путь внутри строки JSON: там он экранирован. */
const inJson = (path: string): string => JSON.stringify(path).slice(1, -1)

/**
 * Пути одной стороны путями другой: по папке в журнале IDE узнаёт свой проект, а где у хозяина
 * профиль, гостю знать незачем.
 */
export const translator =
  (paths: readonly { from: string; to: string }[]) =>
  (text: string): string =>
    paths.reduce(
      (known, { from, to }) => (from ? known.replaceAll(inJson(from), inJson(to)) : known),
      text,
    )
