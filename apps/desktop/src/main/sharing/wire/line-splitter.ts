/** Строка длиннее - не протокол агента: картинки в сообщении заметно меньше. */
export const MAX_LINE_BYTES = 48 * 1024 * 1024

const NEWLINE = 10

/** Строки из потока байт: канал режет их где угодно, и посреди буквы UTF-8 тоже. */
export class LineSplitter {
  private parts: Buffer[] = []
  private size = 0

  constructor(
    private readonly onLine: (line: string) => void,
    private readonly maxBytes = MAX_LINE_BYTES,
  ) {}

  /** Принять байты; строка переросла предел - исключение: такому потоку верить нельзя. */
  push(bytes: Buffer): void {
    let from = 0

    for (let at = bytes.indexOf(NEWLINE); at >= 0; at = bytes.indexOf(NEWLINE, from)) {
      this.keep(bytes.subarray(from, at))
      from = at + 1

      const line = Buffer.concat(this.parts).toString('utf8').replace(/\r$/, '')

      this.parts = []
      this.size = 0
      if (line) this.onLine(line)
    }

    this.keep(bytes.subarray(from))
  }

  private keep(bytes: Buffer) {
    if (bytes.length === 0) return

    this.size += bytes.length

    if (this.size > this.maxBytes) throw new Error('share: a line is too long')

    this.parts.push(bytes)
  }
}
