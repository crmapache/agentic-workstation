import type { TrackerCard } from './tracker'
import { numberedTitle } from './tracker-text'

/**
 * Чего карточка ждёт: задачи доски (ADR 0230) и обстоятельства словами (ADR 0274). Одно правило у
 * главного процесса, окна и телефона: своё «ждёт ли» в каждом месте забыло бы одно из двух.
 */
type Waiting = Pick<TrackerCard, 'blockers' | 'obstacles'>

/** Держит ли карточку хоть что-то: несделанная задача или обстоятельство, которое не случилось. */
export const isHeld = (card: Waiting): boolean =>
  card.blockers.some((one) => !one.done) || card.obstacles.some((one) => !one.done)

/** Чего она ещё ждёт, словами: задачи - номером с заголовком, за ними обстоятельства. */
export const openWaits = (card: Waiting): string[] => [
  ...card.blockers.filter((one) => !one.done).map((one) => numberedTitle(one)),
  ...card.obstacles.filter((one) => !one.done).map((one) => one.text),
]

/** Сколько всего она ждёт и сколько из этого ждать уже не надо: счёт «1/3» на карточке. */
export const waitsProgress = (card: Waiting): { done: number; count: number } => {
  const all = [...card.blockers, ...card.obstacles]

  return { done: all.filter((one) => one.done).length, count: all.length }
}
