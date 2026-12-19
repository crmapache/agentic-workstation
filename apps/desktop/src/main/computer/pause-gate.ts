import type { DeskClock } from './computer-desk.types'
import { ComputerError, asComputerError } from './computer-error'
import { PAUSE_WAIT_MAX_MS } from './computer.constants'

const STILL_PAUSED =
  'The user paused computer use and has not resumed for a long time. Ask them whether to go on.'

/** Вызовы Computer Use, которые ждут, пока человек снимет паузу - капсулы или звонка. */
export class PauseGate {
  private readonly waiters = new Set<() => void>()

  constructor(private readonly clock: DeskClock) {}

  /** Паузы больше нет: ждавшие идут дальше. */
  open(): void {
    for (const resumed of [...this.waiters]) resumed()
  }

  /**
   * Ждать продолжения. Обрыв вызова (отмена, остановка) и потолок паузы капсулы (capped) - отказ
   * со своей причиной; пауза звонка потолка не имеет, её снимает звонок или трубка (ADR 0150).
   * Уборка подписок - одна на все исходы.
   */
  wait(signal: AbortSignal, capped: boolean): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        this.waiters.delete(resumed)
        this.clock.clearTimeout(timer)
        signal.removeEventListener('abort', aborted)
      }
      const resumed = () => {
        cleanup()
        resolve()
      }
      const aborted = () => {
        cleanup()
        reject(asComputerError(signal))
      }
      const timer = capped
        ? this.clock.setTimeout(() => {
            cleanup()
            reject(new ComputerError('paused', STILL_PAUSED))
          }, PAUSE_WAIT_MAX_MS)
        : null

      if (signal.aborted) return aborted()

      this.waiters.add(resumed)
      signal.addEventListener('abort', aborted, { once: true })
    })
  }
}
