import type { DeskClock } from './computer-desk.types'

/**
 * Занят ли экран человека работой ИИ (ADR 0253): капсула и стрелка ИИ на виду. Экран берёт действие
 * и отпускает мысль: после вызова он ещё занят ровно столько, сколько модели обычно надо до
 * следующего шага, - дольше она думает без него. Отпущенный экран - не отпущенный компьютер:
 * другой разговор ждёт конца работы, как и раньше (ComputerDesk).
 */
export class ScreenGrip {
  private isTaken = false
  private timer: unknown = null

  constructor(
    private readonly clock: DeskClock,
    /** Срок вышел, и экран отпущен сам, без вызова снаружи. */
    private readonly rested: () => void,
  ) {}

  get isHeld(): boolean {
    return this.isTaken
  }

  /** Идёт действие (или пауза человека посреди работы): экран занят, срока нет. */
  take(): void {
    this.clock.clearTimeout(this.timer)
    this.isTaken = true
  }

  /** Вызов кончился или модель пишет следующий: занятый экран ждёт её ms. Свободный так и свободен. */
  linger(ms: number): void {
    this.clock.clearTimeout(this.timer)

    if (!this.isTaken) return

    this.timer = this.clock.setTimeout(() => {
      this.isTaken = false
      this.rested()
    }, ms)
  }

  /** Экран больше не нужен - отпустить сейчас. */
  drop(): void {
    this.clock.clearTimeout(this.timer)
    this.isTaken = false
  }
}
