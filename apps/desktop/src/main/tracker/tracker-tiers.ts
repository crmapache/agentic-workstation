import { isRecord } from '@shared/records'
import { dueKey } from '@shared/tracker-repeat'
import type { BoardTier } from '@shared/tracker-waits'
import { TIER, isHeld, tierOf } from '@shared/tracker-waits'

import { dueValue } from './tracker-fields'
import { obstaclesOf } from './tracker-obstacles'
import type { TrackerRecord } from './tracker-records'
import { flagOf, valueOf, numberOf } from './tracker-records'
import { subtasksOf } from './tracker-subtasks'
import type { Ranked, TrackerTree } from './tracker-tree'

/**
 * Ярусы группы (ADR 0295, 0300): сверху то, что можно взять, под ним заблокированные, внизу сделанные.
 * Здесь - что держит карточку по записям и порядок, который из этого выходит.
 */

/** id карточек из поля blockedBy записи: только строки, без повторов. */
export const blockerIdsOf = (record: TrackerRecord): string[] => {
  const value = valueOf(record, 'blockedBy')

  return Array.isArray(value)
    ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id !== ''))]
    : []
}

/**
 * Круги повторяющихся карточек, которые отпустили эту (ADR 0230): поле released, id повторяющейся
 * → срок сделанного круга (dueKey). Сделанный круг не делает повторяющуюся сделанной - она уезжает
 * на следующий срок, - поэтому ждущих её отпускает отметка у них самих.
 */
export const releasedOf = (record: TrackerRecord): Record<string, string> => {
  const value = valueOf(record, 'released')

  return isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).filter(
          (pair): pair is [string, string] => typeof pair[1] === 'string',
        ),
      )
    : {}
}

/**
 * Ждать ли карточку blocker уже не надо: она сделана, или это повторяющаяся, чей круг отпустил
 * ждущую и с тех пор не вернулся назад (её срок позже сделанного круга; «Undo» круга вернёт срок,
 * и ждущая снова ждёт).
 */
export const isMet = (blocker: TrackerRecord, released: Record<string, string>): boolean => {
  const round = released[blocker.id]
  const due = dueValue(blocker)

  return flagOf(blocker, 'done') || (round !== undefined && due !== null && dueKey(due) > round)
}

/** Чего карточка ждёт по записям: ровно то, что спрашивает isHeld. */
const waitingOf = (tree: TrackerTree, card: TrackerRecord) => {
  const released = releasedOf(card)

  return {
    blockers: tree.waitsFor(card.id).map((one) => ({ done: isMet(one, released) })),
    obstacles: obstaclesOf(card),
    subtasks: subtasksOf(tree, card.id),
  }
}

/** Заблокирована ли карточка, даже если на ней стоит «сделано»: такой она станет, когда его снимут. */
export const isHeldIn = (tree: TrackerTree, card: TrackerRecord): boolean =>
  isHeld(waitingOf(tree, card))

export const tierIn = (tree: TrackerTree, card: TrackerRecord): BoardTier =>
  tierOf({ done: flagOf(card, 'done'), ...waitingOf(tree, card) })

const doneAtOf = ({ record }: Ranked): number => numberOf(record, 'doneAt') ?? 0

/**
 * Задачи группы сверху вниз, как их видят: доступные и заблокированные - по месту, сделанные - свежая
 * первой. Места при этом не меняются: разблокированная или открытая снова встаёт туда, где стояла.
 */
export const boardOrder = (tree: TrackerTree, slots: readonly Ranked[]): Ranked[] => {
  const tiers = new Map(slots.map(({ id, record }) => [id, tierIn(tree, record)]))
  const on = (tier: BoardTier) => slots.filter(({ id }) => tiers.get(id) === tier)

  return [
    ...on(TIER.free),
    ...on(TIER.held),
    ...on(TIER.done).sort((a, b) => doneAtOf(b) - doneAtOf(a)),
  ]
}
