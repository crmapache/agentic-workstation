import type { Point, SystemCursor } from './computer.types'

/** Что нужно, чтобы одолжить курсор: где он, поставить его без событий, стрелка человека. */
export type BorrowPort = {
  cursor: () => Point
  /** Поставить курсор в точку без событий мыши и сразу снять задержку ввода после этого. */
  warp: (at: Point) => void
  system: SystemCursor
  /** Подождать, пока система разберёт уже отправленные события; по умолчанию - BORROW_DRAIN_MS. */
  drain?: (() => Promise<void>) | undefined
}

/**
 * Сколько ждать перед возвратом курсора. События мыши система разбирает очередью, а перенос
 * курсора - сразу: без паузы последнее нажатие (оно несёт свою точку) приходило уже после
 * возврата и уводило курсор человека обратно в точку ИИ (живой прогон 2026-11-28). 10 мс хватало
 * в прототипе, здесь - с запасом.
 */
export const BORROW_DRAIN_MS = 20

const drainQueue = () => new Promise<void>((resolve) => setTimeout(resolve, BORROW_DRAIN_MS))

/**
 * Одолжить курсор человека на одно нажатие (ADR 0139). Прототип на macOS 27 (2026-11-28): события
 * мыши прямо в процесс (CGEventPostToPid, CGEventPostToPSN, NSEvent с номером окна) не доходят ни
 * до Калькулятора, ни до Finder, ни до Chrome - нажимает только курсор. Поэтому стрелка человека
 * прячется, работа ставит курсор в свою точку событиями и жмёт, а потом курсор встаёт туда, где
 * был, и стрелка снова видна. Клик так длится около 50 мс, перетаскивание - около 300 мс. Курсор
 * возвращается всегда, и при обрыве; не дала система спрятать стрелку - нажатие всё равно идёт.
 */
export const createBorrow =
  (port: BorrowPort) =>
  async <T>(work: () => Promise<T>): Promise<T> => {
    const home = port.cursor()
    const isHidden = port.system.hide()

    try {
      return await work()
    } finally {
      await (port.drain ?? drainQueue)()
      port.warp(home)
      if (isHidden) port.system.show()
    }
  }
