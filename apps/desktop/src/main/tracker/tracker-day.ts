import type { TrackerDue } from '@shared/tracker'
import { isLockedWith } from '@shared/tracker'
import { daysMovedTo } from '@shared/tracker-subtasks'

import { TrackerError } from './tracker-fields'
import type { GroupPlace } from './tracker-groups'
import { groupOn, groupIdOf } from './tracker-groups'
import type { OpContext } from './tracker-guards'
import { cardSlot } from './tracker-guards'
import type { TrackerRecord } from './tracker-records'
import { refOf, flagOf, valueOf } from './tracker-records'
import { subtasksOf } from './tracker-subtasks'
import type { TrackerTree } from './tracker-tree'
import { cardLock, dueValue } from './tracker-view'

/**
 * День недельного листа (ADR 0289, 0296): карточка стоит в дне своего срока или ближайшей
 * неотмеченной подзадачи. Перенести её на другой день - сменить те даты, из-за которых она тут
 * стояла, поэтому место и даты не расходятся никогда.
 */

/** Срок новой карточки: прислан - он, нет - день, в который её кладут. */
export const dueInPlace = (
  place: GroupPlace,
  due: TrackerDue | null | undefined,
): TrackerDue | null | undefined =>
  due || place.kind !== 'day' || !place.date ? due : { date: place.date, time: null }

type Moved = {
  /** Поля самой карточки: срок и, если его сняли, повтор. */
  fields: Record<string, unknown>
  /** Дни её подзадач, которые переезжают вместе с ней. */
  subtasks: { id: string; due: TrackerDue | null }[]
}

/**
 * Что записать, когда карточку переносят в день (правило - daysMovedTo): дата - его, время
 * остаётся; в «без срока» - сняты срок с повтором и дни подзадач. Пусто - день прежний или место не
 * день. Срок закрытой карточки (ADR 0110) - поле её сценария, а у повторяющейся ещё и круг, который
 * ждёт прогон: карточка, которую держит он, в другой день не переносится, а та, что стоит по
 * подзадаче, - переносится. Правило, скрытое без срока, с новым сроком не оживает - человек видел
 * «Does not repeat».
 */
export const dayMoveOf = (
  ctx: OpContext,
  tree: TrackerTree,
  card: TrackerRecord,
  place: GroupPlace,
): Moved => {
  if (place.kind !== 'day' || place.date === undefined || place.date === tree.dateOf(card))
    return { fields: {}, subtasks: [] }

  const done = flagOf(card, 'done')
  const current = dueValue(card)
  const { due, subtasks } = daysMovedTo(
    { done, due: current, subtasks: subtasksOf(tree, card.id) },
    place.date,
  )

  if (JSON.stringify(due) === JSON.stringify(current)) return { fields: {}, subtasks }
  if (isLockedWith(cardLock(card, ctx.local), done)) throw new TrackerError('locked')

  return {
    fields: {
      due,
      ...(due === null || (current === null && valueOf(card, 'repeat')) ? { repeat: null } : {}),
    },
    subtasks,
  }
}

/**
 * День карточки сменила правка срока или подзадачи - на недельном листе она встала в другой день,
 * последней в нём. was - день до правки.
 */
export const followDay = (
  ctx: OpContext,
  tree: TrackerTree,
  card: TrackerRecord,
  was: string | null,
) => {
  if (tree.dateOf(card) === was || groupOn(tree, refOf(card, 'group') ?? '')?.kind !== 'day') return

  ctx.book.write(card.id, { rank: cardSlot(ctx, tree, groupIdOf(tree, card), null, card.id) }, true)
}
