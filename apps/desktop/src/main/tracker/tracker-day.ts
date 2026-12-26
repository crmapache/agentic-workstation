import type { TrackerDue } from '@shared/tracker'
import { isLockedWith } from '@shared/tracker'

import { TrackerError } from './tracker-fields'
import type { GroupPlace } from './tracker-groups'
import type { OpContext } from './tracker-guards'
import type { TrackerRecord } from './tracker-records'
import { flagOf, valueOf, dueDateOf } from './tracker-records'
import { cardLock, dueValue } from './tracker-view'

/**
 * День недельного листа - срок карточки (ADR 0289): перенести её на другой день и сменить ей срок -
 * одна и та же правка, поэтому место и дата не расходятся никогда.
 */

/** Срок новой карточки: прислан - он, нет - день, в который её кладут. */
export const dueInPlace = (
  place: GroupPlace,
  due: TrackerDue | null | undefined,
): TrackerDue | null | undefined =>
  due || place.kind !== 'day' || !place.date ? due : { date: place.date, time: null }

/**
 * Поля срока карточки, которую переносят в день: дата - его, время срока остаётся; в «без срока» -
 * срок снят вместе с повтором. Пусто - день прежний или место не день. Срок закрытой карточки (ADR
 * 0110) - поле её сценария, а у повторяющейся ещё и круг, который ждёт прогон: в другой день она не
 * переносится. Правило, скрытое без срока, с новым сроком не оживает - человек видел «Does not
 * repeat».
 */
export const dueFieldsFor = (
  ctx: OpContext,
  card: TrackerRecord,
  place: GroupPlace,
): Record<string, unknown> => {
  if (place.kind !== 'day' || place.date === undefined || place.date === dueDateOf(card)) return {}
  if (isLockedWith(cardLock(card, ctx.local), flagOf(card, 'done')))
    throw new TrackerError('locked')
  if (place.date === null) return { due: null, repeat: null }

  const due = dueValue(card)

  return {
    due: { date: place.date, time: due?.time ?? null },
    ...(due === null && valueOf(card, 'repeat') ? { repeat: null } : {}),
  }
}
