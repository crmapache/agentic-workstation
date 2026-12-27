import type { TrackerCard, TrackerGroup } from '@shared/tracker'

import { dueDayOf } from '../tracker.utils'
import type { BoardStart } from './KanbanBoard.types'

/**
 * Карточки колонки, которые держат доску: невыполненные и сделанные, у которых остались открытые
 * пункты со сроком (ADR 0237) - ждём ответа, обещали проверить: это работа, хоть дело и сделано.
 */
const workCardsOf = (group: TrackerGroup): TrackerCard[] =>
  group.tasks.filter((card) => !card.done || card.checks.next !== null)

/**
 * День, которого карточка ждёт: позже сегодня; null - карточка - работа уже сейчас. Работа сейчас -
 * невыполненная без срока, со сроком сегодня или прошедшим, в работе - и любая, у которой пункт
 * пора проверить сегодня или он просрочен. Срок, который не читается датой, - тоже сейчас:
 * сказать, что он впереди, нечем. День карточки знает и её подзадачи (ADR 0296), срок пункта - свой:
 * ждёт она ближайшего.
 */
const waitingDayOf = (card: TrackerCard, today: number): number | null => {
  const check = card.checks.next ? dueDayOf(card.checks.next) : null

  if (check !== null && check <= today) return null
  if (card.done) return check

  const day = card.day && !card.doing ? dueDayOf(card.day) : null

  if (day === null || day <= today) return null

  return check === null ? day : Math.min(day, check)
}

/**
 * Куда встать доске, когда колонок больше, чем видно: к первой колонке с работой на сейчас -
 * невыполненной карточкой без срока, со сроком сегодня или просроченной, или карточкой с пунктом к
 * проверке сегодня или просроченным (ADR 0237); слева сделанное, дальше работа. Карточка со сроком
 * впереди доску не держит (ADR 0171): иначе она стояла бы у неё неделями, а работа на сегодня
 * оставалась за правым краем. Вся невыполненная работа впереди - к колонке ближайшего срока (из
 * равных - левая). Сделано всё - в конец, карточек нет вовсе - в начало. today - местная полночь.
 */
export const boardStartOf = (groups: readonly TrackerGroup[], today: number): BoardStart => {
  let next: { id: string; day: number } | null = null

  for (const group of groups) {
    for (const card of workCardsOf(group)) {
      const day = waitingDayOf(card, today)

      if (day === null) return { kind: 'column', id: group.id }
      if (!next || day < next.day) next = { id: group.id, day }
    }
  }

  if (next) return { kind: 'column', id: next.id }

  return groups.some((group) => group.tasks.length > 0) ? { kind: 'end' } : null
}
