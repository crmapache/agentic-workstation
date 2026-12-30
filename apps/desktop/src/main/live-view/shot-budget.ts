/** Сколько кадров подряд, сколько потом в секунду и как часто, пока запас есть. */
export type ShotPace = { burst: number; perSecond: number; fastGapMs: number }

/**
 * Запас кадров записи или телефона: наполняется со временем, тратится кадрами. Движение мыши и смена
 * страницы идут плавно, а крутящаяся реклама или видео на странице не раздувают файл и не съедают
 * мобильную сеть.
 */
export class ShotBudget {
  private left: number
  private at: number
  private takenAt = Number.NEGATIVE_INFINITY

  constructor(
    private readonly pace: ShotPace,
    private readonly now: () => number,
  ) {
    this.left = pace.burst
    this.at = now()
  }

  /** Кадр взят. */
  take(): void {
    this.refill()
    this.left = Math.max(0, this.left - 1)
    this.takenAt = this.now()
  }

  /** Через сколько мс можно взять следующий: и запас нужен, и кадры не чаще самой частой съёмки. */
  wait(): number {
    const { perSecond, fastGapMs } = this.pace

    this.refill()

    const forStock = this.left >= 1 ? 0 : ((1 - this.left) / perSecond) * 1000

    return Math.ceil(Math.max(0, forStock, this.takenAt + fastGapMs - this.now()))
  }

  /** Как часто просить кадры у источника: лишние он тогда и не снимает. */
  gapMs(): number {
    const { burst, perSecond, fastGapMs } = this.pace

    this.refill()

    return this.left > burst / 4 ? fastGapMs : 1000 / perSecond
  }

  private refill(): void {
    const { burst, perSecond } = this.pace
    const now = this.now()

    this.left = Math.min(burst, this.left + ((now - this.at) * perSecond) / 1000)
    this.at = now
  }
}
