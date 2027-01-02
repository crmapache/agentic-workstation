import type { ComputerDesk } from './computer-desk'
import { ComputerError } from './computer-error'
import { LIVE_MOTION, PERSON_BUSY } from './computer-hand'
import type { ComputerHand } from './computer-hand'
import { actedAgo, isActedSince } from './computer-seen'
import type { Seen, Glance } from './computer-seen'
import { STILL_MS, STILL_POLL_MS, STILL_WAIT_MAX_MS } from './computer.constants'
import type { FrontReturn } from './front-window'

export type PersonTurnPorts = {
  desk: Pick<ComputerDesk, 'personActs'>
  hand: Pick<ComputerHand, 'pause' | 'waitForStill'>
  front: FrontReturn
  seenBy: (key: string) => Seen | undefined
  glance: () => Glance
}

/**
 * Экран у ИИ и человека один (ADR 0322): человек взялся за мышь - работа ждёт, пока он не отпустит, а
 * кончилась - впереди снова его окно.
 */
export class PersonTurn {
  constructor(private readonly ports: PersonTurnPorts) {}

  /** Держит кнопку или модификатор, а на Windows и двигает мышь: рука ждёт тишины перед действием. */
  async letGo(key: string, signal: AbortSignal): Promise<void> {
    const { desk, hand } = this.ports

    await hand
      .waitForStill(signal, () => desk.personActs(key, true))
      .finally(() => desk.personActs(key, false))
  }

  /**
   * Человек взялся за мышь или клавиатуру после снимка ИИ: работа замирает, пока он не отпустит на
   * STILL_MS, а не бросается - он её уже разрешил. Перешёл в другое окно - вернуть потом надо будет
   * его.
   */
  async letFinish(key: string, signal: AbortSignal): Promise<void> {
    const { desk, hand, front, glance } = this.ports
    // Часы взгляда: ими же датирован ввод.
    const { now } = LIVE_MOTION

    if (!this.isBusy(key)) return

    const isActing = () => (actedAgo(glance(), now()) ?? STILL_MS) < STILL_MS
    const from = now()

    desk.personActs(key, isActing())

    try {
      while (isActing()) {
        if (now() - from > STILL_WAIT_MAX_MS) throw new ComputerError('interrupted', PERSON_BUSY)

        await hand.pause(STILL_POLL_MS, signal)
      }
    } finally {
      desk.personActs(key, false)
    }

    front.moved(key)
  }

  /** ИИ отдал экран посреди хода (done): окно человека - вперёд. */
  giveBack(key: string): void {
    this.ports.front.leave(key, this.isBusy(key))
  }

  /** Конец работы: человек был в другом приложении - оно снова впереди; ответ - был ли. */
  returnOutside(key: string): boolean {
    const { front } = this.ports
    const wasOutside = front.takeOutside(key)

    if (wasOutside) front.leave(key, this.isBusy(key))
    else front.forget(key)

    return wasOutside
  }

  /** Человек нажимал, печатал или крутил колесо после последнего снимка: он работает сам. */
  private isBusy(key: string): boolean {
    const seen = this.ports.seenBy(key)

    return seen !== undefined && isActedSince(seen, this.ports.glance())
  }
}
