/**
 * Дела по порядку: пока никто не ждёт, дело делается сразу, как без очереди вовсе; ждёт (работает хук
 * человека) - следующее встаёт за ним.
 */
export class InOrder {
  private tail: Promise<void> | null = null

  next(work: () => Promise<void> | void): void {
    const done = this.tail ? this.tail.then(work) : work()

    if (!(done instanceof Promise)) return

    const tail: Promise<void> = done
      .catch((error: unknown) => console.warn('[sharing] строка чата не обработалась', error))
      .finally(() => {
        if (this.tail === tail) this.tail = null
      })

    this.tail = tail
  }
}
