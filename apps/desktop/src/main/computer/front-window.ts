/** Окно, в котором был человек: чьё оно и как вернуть его вперёд. */
export type FrontWindow = {
  /** Окно самой IDE: её выводит вперёд она сама, с чатом (ADR 0130). */
  isOwn: boolean
  bringBack: () => boolean
  /** Отпустить то, чем система помнит окно. */
  release: () => void
}

/** Окно впереди сейчас; не узнать (рабочий стол, система не сказала) - null. */
export type FrontPort = () => FrontWindow | null

export type FrontReturnPorts = {
  /**
   * Человек не выключил возврат в Settings → Chat, и разговор не идёт голосом: там приложение, о
   * котором говорят, остаётся впереди.
   */
  isWanted: (key: string) => boolean
  /** Вывести вперёд окно IDE, как оно есть. */
  raiseIde: () => void
}

/**
 * Возврат окна человека (ADR 0322): ИИ берёт экран - запоминается окно, которое было впереди, отдаёт
 * (последний шаг или конец работы) - оно снова впереди. Одно окно на разговор: пока экран у него,
 * впереди окна его работы, и запоминать их незачем.
 */
export class FrontReturn {
  ports: FrontReturnPorts = { isWanted: () => false, raiseIde: () => undefined }

  private readonly kept = new Map<string, FrontWindow>()
  /** Разговоры, чей человек был не в IDE: к чату его после их работы не возвращают. */
  private readonly outside = new Set<string>()

  constructor(private readonly front: FrontPort) {}

  /** ИИ сейчас возьмёт экран; уже взял - окно то же. */
  enter(key: string): void {
    if (this.kept.has(key)) return

    const window = this.front()

    if (!window) return

    this.kept.set(key, window)
    if (window.isOwn) this.outside.delete(key)
    else this.outside.add(key)
  }

  /** Человек посреди работы перешёл в другое окно: вернуть надо будет уже его. */
  moved(key: string): void {
    this.drop(key)
    this.enter(key)
  }

  /** Экран больше не нужен: окно человека - вперёд. Он уже нажимал сам (isBusy) - не трогать. */
  leave(key: string, isBusy: boolean): void {
    const window = this.kept.get(key)

    if (!window) return

    if (!isBusy && this.ports.isWanted(key)) {
      if (window.isOwn) this.ports.raiseIde()
      else if (!window.bringBack()) console.warn('[computer] окно человека не вышло вперёд')
    }

    this.drop(key)
  }

  /** Был ли человек не в IDE, когда ИИ брал экран. Спрашивается в конце работы, один раз. */
  takeOutside(key: string): boolean {
    return this.outside.delete(key)
  }

  forget(key: string): void {
    this.drop(key)
    this.outside.delete(key)
  }

  private drop(key: string): void {
    this.kept.get(key)?.release()
    this.kept.delete(key)
  }
}
