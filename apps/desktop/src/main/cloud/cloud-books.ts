import type { SyncCollection } from './cloud-sync'

/** Книга, которую синхронизирует облако: записи, курсор, аккаунт и перемены. */
export type CloudBook = SyncCollection & {
  readonly account: string | null
  switchAccount: (account: string) => void
  /** Подписка на перемены: local - своя правка, её надо отправить. Возвращает отписку. */
  onChange: (listener: (change: string) => void) => () => void
}

/**
 * Несколько книг одним аккаунтом облака (ADR 0168): трекер и хранилище секретов. Записи всех
 * книг лежат в одном аккаунте под одним шифром, сервер их не различает - вид записи внутри шифра.
 * Каждая книга берёт из забора только свои записи (чужой вид пропускает) и сама отвечает за
 * свои id. Курсор - наименьший из книг: новая книга (хранилище на машине, где трекер давно
 * синхронизирован) заберёт аккаунт с начала, а остальные пропустят уже слитое.
 */
export class CloudBooks implements CloudBook {
  constructor(private readonly books: readonly CloudBook[]) {}

  /**
   * Аккаунт - первый известный: по нему облако решает, потерян ли ключ. Книга без аккаунта
   * (новая) переходит в него при первой смене аккаунта.
   */
  get account(): string | null {
    return this.books.find((book) => book.account !== null)?.account ?? null
  }

  /** Другой аккаунт - только тем книгам, что жили не в нём: остальным заново слать нечего. */
  switchAccount(account: string) {
    for (const book of this.books) if (book.account !== account) book.switchAccount(account)
  }

  onChange(listener: (change: string) => void): () => void {
    const stops = this.books.map((book) => book.onChange(listener))

    return () => {
      for (const stop of stops) stop()
    }
  }

  get cursor(): number {
    return Math.min(...this.books.map((book) => book.cursor))
  }

  set cursor(value: number) {
    for (const book of this.books) book.cursor = value
  }

  get pending(): number {
    return this.books.reduce((sum, book) => sum + book.pending, 0)
  }

  outgoing() {
    return this.books.flatMap((book) => book.outgoing())
  }

  acknowledge(id: string, rev: number, text: string) {
    for (const book of this.books) book.acknowledge(id, rev, text)
  }

  absorb(pulled: { id: string; rev: number; text: string }[]) {
    for (const book of this.books) book.absorb(pulled)
  }

  rebase(id: string, rev: number) {
    for (const book of this.books) book.rebase(id, rev)
  }

  restart() {
    for (const book of this.books) book.restart()
  }
}
