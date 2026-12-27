import type { TrackerCard, TrackerBlocker, TrackerObstacle } from './tracker'
import { openSubtasks, subtasksHold } from './tracker-subtasks'
import { numberedTitle } from './tracker-text'

/**
 * Чего карточка ждёт: задачи доски (ADR 0230), обстоятельства словами (ADR 0274) и подзадачи, когда
 * ждут все неотмеченные (ADR 0296). Одно правило у главного процесса, окна и телефона: своё «ждёт
 * ли» в каждом месте забыло бы одно из трёх.
 */
type Outside = {
  blockers: readonly Pick<TrackerBlocker, 'done'>[]
  obstacles: readonly Pick<TrackerObstacle, 'done'>[]
}
type Waiting = Outside & Pick<TrackerCard, 'subtasks'>

/** Держит ли карточку то, что вне её: несделанная задача или обстоятельство, которое не случилось. */
export const isHeldOutside = (card: Outside): boolean =>
  card.blockers.some((one) => !one.done) || card.obstacles.some((one) => !one.done)

/** Держит ли карточку хоть что-то - снаружи или её же подзадачи. */
export const isHeld = (card: Waiting): boolean => isHeldOutside(card) || subtasksHold(card.subtasks)

/**
 * Ярус карточки в группе (ADR 0295, 0300): сверху то, что можно взять, ниже заблокированные, внизу
 * сделанные. По одному правилу порядок ставит главный процесс, а окно решает, куда ляжет бросок.
 */
export const TIER = { free: 0, held: 1, done: 2 } as const

export type BoardTier = (typeof TIER)[keyof typeof TIER]

export const tierOf = (card: Waiting & { done: boolean }): BoardTier =>
  card.done ? TIER.done : isHeld(card) ? TIER.held : TIER.free

/**
 * Чего она ещё ждёт, словами: задачи - номером с заголовком, за ними обстоятельства и чего ждут
 * подзадачи, если держат карточку они.
 */
export const openWaits = (
  card: Pick<TrackerCard, 'blockers' | 'obstacles' | 'subtasks'>,
): string[] => [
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
