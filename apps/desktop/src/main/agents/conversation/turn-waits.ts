/**
 * Кто ждёт конца хода: откат после остановки режет разговор, только когда ход его отпустил.
 * Ждущих будит конец хода (итог или выход сессии), а не опрос по таймеру.
 */
export class TurnWaits {
  private waiting: ((ended: boolean) => void)[] = []

  /** Сбывается true, когда ход кончится, false - если не кончился за ms. */
  wait(ms: number): Promise<boolean> {
    return new Promise((resolve) => {
      const done = (ended: boolean) => {
        clearTimeout(timer)
        this.waiting = this.waiting.filter((entry) => entry !== done)
        resolve(ended)
      }
      const timer = setTimeout(() => done(false), ms)

      this.waiting.push(done)
    })
  }

  /**
   * Сбывается true, когда хода нет в момент проверки, false - если так и не стало за ms. Конец
   * хода будит, но не решает: по нему же очередь может сразу начать следующий ход («отправить
   * сейчас»), и тогда ждать дальше.
   */
  async idle(active: () => boolean, ms: number): Promise<boolean> {
    const deadline = Date.now() + ms

    while (active()) {
      const left = deadline - Date.now()

      if (left <= 0 || !(await this.wait(left))) return !active()
    }

    return true
  }

  /** Ход кончился: все ждавшие узнают об этом. */
  release(): void {
    for (const done of [...this.waiting]) done(true)
  }
}
