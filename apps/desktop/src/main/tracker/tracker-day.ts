import type { TrackerDue } from '@shared/tracker'
import { isLockedWith } from '@shared/tracker'

import type { OpContext } from './tracker-guards'
import type { TrackerRecord } from './tracker-records'
import { refOf, flagOf, valueOf } from './tracker-records'
import type { TrackerTree } from './tracker-tree'
import { cardLock, dueValue, groupDay } from './tracker-view'

/**
 * Колонка за день (ADR 0181): поток недели с колонками по дням держит срок карточки в своей
 * колонке. Перенос в такую колонку - то же, что перенос срока на её день.
 */

/**
 * Закрыта ли карточка (ADR 0110): её срок - поле сценария, а у повторяющейся ещё и круг, который
 * ждёт прогон. Такой срок перенос не трогает.
 */
const isClosed = (ctx: OpContext, record: TrackerRecord) =>
  isLockedWith(cardLock(record, ctx.local), flagOf(record, 'done'))

/**
 * Новый срок карточки, если она не закрыта. Правило, скрытое без срока, не оживает с новым
 * сроком - как у правки карточки (человек видел «Does not repeat»).
 */
const setDue = (ctx: OpContext, record: TrackerRecord, due: TrackerDue) => {
  if (isClosed(ctx, record)) return

  const hidden = dueValue(record) === null && valueOf(record, 'repeat') ? { repeat: null } : {}

  ctx.book.write(record.id, { due, ...hidden }, true)
}

/**
 * Срок перенесённой карточки. Колонка, куда она встала, стоит за день, и это другая колонка:
 * карточка встаёт на этот день (время срока остаётся, без срока - весь день). Перенос внутри
 * колонки и в колонку без дня срок не меняет. Задачи, которые её ждут, остаются на своих днях:
 * они держатся за неё ожиданием, а не местом (ADR 0230).
 *
 * Зовётся до переноса: запись карточки меняется на месте, и после переноса прежней колонки по
 * доске уже не видно. Ответ - что сделать после, с колонкой, куда встала.
 */
export const dayFollower = (ctx: OpContext, tree: TrackerTree, card: TrackerRecord) => {
  const from = refOf(card, 'group')

  return (to: string) => {
    const day = from === to ? null : groupDay(tree.alive(to, 'group'))

    // Закрытая карточка едет без смены срока.
    if (!day || isClosed(ctx, card)) return

    setDue(ctx, card, { date: day, time: dueValue(card)?.time ?? null })
  }
}
