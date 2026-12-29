import { BATCH_MS } from '../wire/channels'

/** По скольким последним секундам судить о скорости. */
const WINDOW_MS = 10_000

/**
 * Релей закрывает соединение, приславшее за минуту больше 6000 кадров, - сразу для всех ключей этого
 * компьютера. Каждый ключ копит записи сам, поэтому темп общий: кадров много - пачки реже.
 */
const PACES = [
  { framesPerSecond: 70, batchMs: 400 },
  { framesPerSecond: 45, batchMs: 120 },
] as const

export class FramePace {
  /** Кадры по секундам: номер секунды и сколько их ушло. */
  private readonly seconds = new Map<number, number>()

  constructor(private readonly now: () => number = Date.now) {}

  note(): void {
    const second = Math.floor(this.now() / 1000)

    this.seconds.set(second, (this.seconds.get(second) ?? 0) + 1)
    for (const old of this.seconds.keys()) {
      if (old <= second - WINDOW_MS / 1000) this.seconds.delete(old)
    }
  }

  batchMs(): number {
    const second = Math.floor(this.now() / 1000)
    const frames = [...this.seconds]
      .filter(([at]) => at > second - WINDOW_MS / 1000)
      .reduce((sum, [, count]) => sum + count, 0)
    const rate = frames / (WINDOW_MS / 1000)

    return PACES.find((pace) => rate > pace.framesPerSecond)?.batchMs ?? BATCH_MS
  }
}
