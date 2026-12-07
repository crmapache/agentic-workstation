/**
 * Пауза звонка (ADR 0150): стоит ли он и кто ждёт продолжения. Ждут показ Walkthrough и действия
 * Computer Use: пока звонок на паузе, ИИ ничего не делает на экране.
 */
export class CallPause {
  private on = false
  private waiters: (() => void)[] = []

  get isOn(): boolean {
    return this.on
  }

  /** Встать на паузу; уже стоит - false. */
  start(): boolean {
    if (this.on) return false

    this.on = true

    return true
  }

  /** Снять паузу; её не было - false. */
  stop(): boolean {
    if (!this.on) return false

    this.on = false
    this.wake()

    return true
  }

  /** Паузы нет: сразу, с её снятием или с концом звонка (release). */
  passed(): Promise<void> {
    return this.on ? new Promise((resolve) => this.waiters.push(resolve)) : Promise.resolve()
  }

  /** Звонок кончился: ждать продолжения некому. */
  release(): void {
    this.wake()
  }

  private wake(): void {
    const waiters = this.waiters

    this.waiters = []

    for (const resolve of waiters) resolve()
  }
}
