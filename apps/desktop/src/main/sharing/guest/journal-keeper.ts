import { stat, truncate, appendFile } from 'node:fs/promises'

import type { JournalBook } from './journal-book'
import { ensureDirOf } from './journal-book'

export type JournalPiece = { session: string; file: string; text: string; host: number }

const sizeOf = (file: string): Promise<number> =>
  stat(file).then(
    ({ size }) => size,
    () => 0,
  )

/**
 * Свои копии разговоров на чужом аккаунте: туда же, где лежат обычные, - история, поиск и статистика
 * находят их сами, и отзыв ключа переписку не уносит. Строки ложатся по порядку, и пока они не
 * легли, процесс для ядра ещё не кончился. Не записался кусок (диск полон) - он ждёт в памяти вместе
 * со следующими: отметка в книге сверки за него не уходит, иначе хозяин счёл бы его доставленным.
 */
export class JournalKeeper {
  private readonly waiting: JournalPiece[] = []
  private writing: Promise<void> = Promise.resolve()

  constructor(
    private readonly book: JournalBook,
    private readonly key: string,
    private readonly append: typeof appendFile = appendFile,
  ) {}

  keep(piece: JournalPiece): void {
    this.waiting.push(piece)
    this.writing = this.writing.then(() => this.write())
  }

  /** Всё, что пришло, - на диск; то, что не легло раньше, пробуется ещё раз. */
  done(): Promise<void> {
    this.writing = this.writing.then(() => this.write())

    return this.writing
  }

  private async write(): Promise<void> {
    for (let [piece] = this.waiting; piece; [piece] = this.waiting) {
      const { session, file, text, host } = piece

      try {
        await ensureDirOf(file)
        await this.appendWhole(file, text)
        await this.book.note(session, this.key, file, host)
      } catch (error) {
        console.warn('[sharing] переписка не записалась', error)

        return
      }

      this.waiting.shift()
    }
  }

  /** Полстроки в журнале хуже, чем ни одной: не легло целиком - файл возвращается к прежней длине. */
  private async appendWhole(file: string, text: string): Promise<void> {
    const before = await sizeOf(file)

    try {
      await this.append(file, text, { mode: 0o600 })
    } catch (error) {
      if ((await sizeOf(file)) > before) await truncate(file, before).catch(() => undefined)
      throw error
    }
  }
}
