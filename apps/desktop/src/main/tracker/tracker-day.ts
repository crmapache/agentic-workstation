import type { TrackerDue } from '@shared/tracker'
import { isLockedWith } from '@shared/tracker'
import { dateOfDay, dayNumber } from '@shared/tracker-repeat'

import type { OpContext } from './tracker-guards'
import type { TrackerRecord } from './tracker-records'
import { refOf, flagOf, valueOf } from './tracker-records'
import type { TrackerTree } from './tracker-tree'
import { cardOf, dueValue, groupDay } from './tracker-view'

/**
 * Колонка за день (ADR 0181): поток недели с колонками по дням держит срок карточки в своей
 * колонке. Перенос в такую колонку - то же, что перенос срока на её день.
 */

/**
 * Закрыта ли карточка (ADR 0110): её срок - поле сценария, а у повторяющейся ещё и круг, который
 * ждёт прогон. Такой срок перенос не трогает.
 */
const isClosed = (ctx: OpContext, record: TrackerRecord) =>
  isLockedWith(cardOf(record, ctx.local).lock, flagOf(record, 'done'))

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
 * Срок перенесённой карточки и того, что едет с ней. Колонка, куда она встала, стоит за день, и
 * это другая колонка: карточка встаёт на этот день (время срока остаётся, без срока - весь день),
 * а продолжения задачи сдвигаются на столько же дней, сколько она сама, - «проверить через два
 * дня» остаётся через два дня. Откуда считать сдвиг - её прежний срок, без него - день прежней
 * колонки; не от чего - продолжения не трогаем. Перенос внутри колонки и в колонку без дня срок
 * не меняет.
 *
 * Зовётся до переноса: запись карточки меняется на месте, и после переноса прежней колонки и
 * тех, кто ехал с ней, по доске уже не видно. Ответ - что сделать после, с колонкой, куда встала.
 */
export const dayFollower = (ctx: OpContext, tree: TrackerTree, card: TrackerRecord) => {
  const from = refOf(tree.rootOf(card.id) ?? card, 'group')
  const fromDay = from ? groupDay(tree.get(from)) : null
  const riders = tree.followUps(card.id).map((one) => one.record)

  return (to: string) => {
    const day = from === to ? null : groupDay(tree.alive(to, 'group'))

    // Закрытая карточка едет без смены срока - и продолжения при ней остаются на своих днях.
    if (!day || isClosed(ctx, card)) return

    const due = dueValue(card)
    const anchor = due?.date ?? fromDay

    setDue(ctx, card, { date: day, time: due?.time ?? null })

    const target = dayNumber(day)
    const start = anchor === null ? null : dayNumber(anchor)

    if (target === null || start === null || target === start) return

    for (const record of riders) {
      const own = dueValue(record)
      const number = own ? dayNumber(own.date) : null

      if (own && number !== null)
        setDue(ctx, record, { date: dateOfDay(number + target - start), time: own.time })
    }
  }
}
