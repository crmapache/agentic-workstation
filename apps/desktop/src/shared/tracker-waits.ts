import type { TrackerCard } from './tracker'
import { openSubtasks, subtasksHold } from './tracker-subtasks'
import { numberedTitle } from './tracker-text'

/**
 * Чего карточка ждёт: задачи доски (ADR 0230), обстоятельства словами (ADR 0274) и подзадачи, когда
 * ждут все неотмеченные (ADR 0296). Одно правило у главного процесса, окна и телефона: своё «ждёт
 * ли» в каждом месте забыло бы одно из трёх.
 */
type Outside = Pick<TrackerCard, 'blockers' | 'obstacles'>
type Waiting = Outside & Pick<TrackerCard, 'subtasks'>

/** Держит ли карточку то, что вне её: несделанная задача или обстоятельство, которое не случилось. */
export const isHeldOutside = (card: Outside): boolean =>
  card.blockers.some((one) => !one.done) || card.obstacles.some((one) => !one.done)

/** Держит ли карточку хоть что-то - снаружи или её же подзадачи. */
export const isHeld = (card: Waiting): boolean => isHeldOutside(card) || subtasksHold(card.subtasks)

/**
 * Чего она ещё ждёт, словами: задачи - номером с заголовком, за ними обстоятельства и чего ждут
 * подзадачи, если держат карточку они.
 */
export const openWaits = (card: Waiting): string[] => [
  ...card.blockers.filter((one) => !one.done).map((one) => numberedTitle(one)),
  ...card.obstacles.filter((one) => !one.done).map((one) => one.text),
  ...(subtasksHold(card.subtasks) ? openSubtasks(card.subtasks).map((one) => one.waits) : []),
]

/**
 * Сколько задач и обстоятельств она ждёт и сколько из них ждать уже не надо: счёт «1/3» на карточке.
 * У подзадач счёт свой.
 */
export const waitsProgress = (card: Outside): { done: number; count: number } => {
  const all = [...card.blockers, ...card.obstacles]

  return { done: all.filter((one) => one.done).length, count: all.length }
}
