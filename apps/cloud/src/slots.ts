/**
 * Сколько тяжёлых ответов идёт разом: каждый держит в памяти кусок файла, пока гость его не забрал.
 * Место кончилось - ответ ждёт очереди, а не получает отказ: браузер просит все картинки страницы сразу,
 * и это не нападение. Не дождался - null.
 */
export class Slots {
  private readonly perKey: number
  private readonly total: number
  private readonly waitMs: number
  private readonly busy = new Map<string, number>()
  private readonly queue: { key: string; take: () => void }[] = []
  private count = 0

  constructor(options: { perKey: number; total: number; waitMs: number }) {
    this.perKey = options.perKey
    this.total = options.total
    this.waitMs = options.waitMs
  }

  /** Занять место; ответ - как его вернуть. */
  acquire(key: string): Promise<(() => void) | null> {
    if (this.fits(key)) return Promise.resolve(this.take(key))
    // Очередь тоже не резиновая: дальше ждать нет смысла.
    if (this.queue.length >= this.total) return Promise.resolve(null)

    return new Promise((resolve) => {
      const entry = {
        key,
        take: () => {
          clearTimeout(timer)
          resolve(this.take(key))
        },
      }
      const timer = setTimeout(() => {
        this.queue.splice(this.queue.indexOf(entry), 1)
        resolve(null)
      }, this.waitMs)
      timer.unref()
      this.queue.push(entry)
    })
  }

  private fits(key: string): boolean {
    return this.count < this.total && (this.busy.get(key) ?? 0) < this.perKey
  }

  private take(key: string): () => void {
    this.count += 1
    this.busy.set(key, (this.busy.get(key) ?? 0) + 1)
    let isHeld = true

    return () => {
      if (!isHeld) return
      isHeld = false
      this.count -= 1
      const left = (this.busy.get(key) ?? 1) - 1
      if (left > 0) this.busy.set(key, left)
      else this.busy.delete(key)
      const next = this.queue.findIndex((one) => this.fits(one.key))
      if (next >= 0) this.queue.splice(next, 1)[0]?.take()
    }
  }
}
