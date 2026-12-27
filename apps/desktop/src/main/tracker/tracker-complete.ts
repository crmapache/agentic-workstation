import type { TrackerOp, TrackerDue, TrackerRepeat, TrackerRepeated } from '@shared/tracker'
import { shiftDate } from '@shared/tracker-days'
import {
  dueKey,
  dateOfDay,
  dayNumber,
  weekdayOf,
  dueForRule,
  nextRepeat,
  todayNumber,
} from '@shared/tracker-repeat'

import type { TrackerBook } from './tracker-book'
import { dueValue } from './tracker-fields'
import { followDone } from './tracker-groups'
import { flagOf } from './tracker-records'
import type { TrackerRecord } from './tracker-records'
import { roundOf, closedWith, subtasksOf, tickFields } from './tracker-subtasks'
import { releasedOf } from './tracker-tiers'
import type { TrackerTree } from './tracker-tree'
import { repeatValue } from './tracker-view'

/**
 * Срок и повтор карточки вместе (ADR 0103): повтор держится за срок, а отметка «сделано» у
 * повторяющейся карточки сдвигает срок, а не гасит её.
 */

type Timing = { due: TrackerDue | null; repeat: TrackerRepeat | null }

/** Только присланное: правка без ключа поле не трогает. */
const given = (timing: Partial<Timing>): Partial<Timing> => ({
  ...(timing.due !== undefined && { due: timing.due }),
  ...(timing.repeat !== undefined && { repeat: timing.repeat }),
})

/** Правило с началом: пустое начало - день срока; недельный повтор без дней - день начала. */
const anchored = (repeat: TrackerRepeat, date: string): TrackerRepeat => {
  const start = repeat.start || date
  const day = dayNumber(start)

  return {
    ...repeat,
    start,
    weekdays:
      repeat.unit === 'week' && !repeat.fromDone && repeat.weekdays.length === 0 && day !== null
        ? [weekdayOf(day)]
        : repeat.weekdays,
  }
}

/**
 * Что записать в срок и повтор правкой (undefined - не трогать). Снятый срок снимает и повтор: без
 * срока повторять нечего. Новое правило без срока ставит срок на свой первый день от сегодня;
 * новое правило, которому нынешний срок не подходит («каждый понедельник» у карточки на среду),
 * переносит срок на свой ближайший день, как в Todoist. Срок, присланный той же правкой, - как
 * прислан: человек выбрал его сам.
 */
export const timingOf = (
  current: Timing,
  incoming: Partial<Timing>,
  now: number,
): Partial<Timing> => {
  const rule = incoming.repeat

  if (!rule) {
    const clearsRule = incoming.due === null && rule === undefined && current.repeat !== null

    return clearsRule ? { due: null, repeat: null } : given(incoming)
  }

  const due = incoming.due === undefined ? current.due : incoming.due
  const today = dateOfDay(todayNumber(now))
  const repeat = anchored(rule, due?.date ?? today)

  // Срок, присланный той же правкой, человек выбрал сам - его не двигаем.
  const placed = due && incoming.due !== undefined ? due : dueForRule(repeat, due, today)

  return { ...given(incoming), repeat, ...(placed !== due && { due: placed }) }
}

/**
 * Подзадачи повторяющейся в новом круге (ADR 0296): снова не отмечены, а их дни сдвинуты вместе со
 * сроком карточки. Чего ждали, остаётся: в новом круге ждут того же. Зовётся до записи нового круга
 * карточке: после неё прежние галочки уже не читаются. Ответ - правки «Undo».
 */
const nextRound = (
  book: TrackerBook,
  tree: TrackerTree,
  cardId: string,
  from: TrackerDue,
  to: TrackerDue,
): TrackerOp[] => {
  const days = (dayNumber(to.date) ?? 0) - (dayNumber(from.date) ?? 0)

  return subtasksOf(tree, cardId).map(({ id, done, due }): TrackerOp => {
    book.write(id, { done: false, due: due && { ...due, date: shiftDate(due.date, days) } }, true)

    return { kind: 'subtask.update', id, fields: { done, due } }
  })
}

/** Снятая галочка: карточка снова открыта и уходит из колонки сделанного. */
export const openAgain = (book: TrackerBook, tree: TrackerTree, card: TrackerRecord) => {
  book.write(card.id, { done: false, doneAt: null, doneByRun: false }, true)
  followDone(book, tree, card)
}

/**
 * Отметить карточку сделанной. Повторяющаяся не гаснет: срок уходит на следующий день правила, а
 * задачи, которые её ждут, этот круг отпускает (released, ADR 0230): иначе они ждали бы её вечно -
 * сделанной она не бывает. Сделанные из них снова открыты - их черёд в новом круге. sentAt - когда её
 * отправили прогоном, если отмечает очередь (nextRepeat); сделанная очередью закрыта на правку
 * (doneByRun, ADR 0110). На канбане с колонкой сделанного карточка уезжает в неё (ADR 0289). Можно ли
 * закрывать с неотмеченными подзадачами, решает тот, кто зовёт (ADR 0296): здесь оставшиеся отмечены
 * вместе с карточкой, а у повторяющейся начат их новый круг. Ответ - что вернёт «Undo»; null -
 * обычная карточка, она просто сделана.
 */
export const completeCard = (
  book: TrackerBook,
  tree: TrackerTree,
  card: TrackerRecord,
  now: number,
  sentAt: number | null = null,
): TrackerRepeated | null => {
  const repeat = repeatValue(card)
  const due = dueValue(card)
  // Сделанная - уже не в работе (ADR 0158); у повторяющейся круг закрыт, следующий ещё не начат.
  const wasDoing = flagOf(card, 'doing')

  if (!repeat || !due) {
    for (const { id, record } of tree.children(card.id, 'subtask'))
      book.write(id, tickFields(record, card, true), true)

    book.write(
      card.id,
      {
        done: true,
        doneAt: now,
        doneByRun: sentAt !== null,
        doing: false,
        closed: closedWith(tree, card.id),
      },
      true,
    )
    followDone(book, tree, card)

    return null
  }

  const next = nextRepeat(repeat, due, now, sentAt)
  const waiting = tree.waitingFor(card.id)
  const reopened = waiting.filter((one) => flagOf(one, 'done')).map((one) => one.id)
  const steps = nextRound(book, tree, card.id, due, next)

  // Карточка, сделанная до того, как у неё появился повтор, снова открыта: дальше её круг.
  book.write(
    card.id,
    {
      due: next,
      done: false,
      doneAt: null,
      doneByRun: false,
      doing: false,
      // Галочки прошлого круга, приехавшие с другого компьютера, в новом не стоят (ADR 0296).
      ...(steps.length > 0 && { round: roundOf(card) + 1 }),
    },
    true,
  )

  for (const one of waiting) {
    book.write(one.id, { released: { ...releasedOf(one), [card.id]: dueKey(due) } }, true)
  }

  for (const one of waiting.filter(({ id }) => reopened.includes(id))) openAgain(book, tree, one)

  // Сначала снова сделанные ждущие, потом прежний срок: со сроком назад круг их уже не отпускает, и
  // «сделано» ждущей отказало бы. Подзадачи - до срока: их отметки держат карточку в её дне.
  const undo: TrackerOp[] = [
    ...steps,
    ...reopened.map((id): TrackerOp => ({ kind: 'card.update', id, fields: { done: true } })),
    { kind: 'card.update', id: card.id, fields: { due, ...(wasDoing && { doing: true }) } },
  ]

  return { cardId: card.id, due: next, undo }
}
