import type { TrackerCard, TrackerFlow, TrackerGroup } from '@shared/tracker'

import { dueDayOf } from '../tracker.utils'
import type { RowSpan, RowStart } from './FlowSection.types'

/** Запас на дробные пиксели раскладки: край колонки на 840.4 - это ещё 840. */
const PIXEL_SLACK = 1

/** Невыполненные карточки колонки: задачи и их продолжения. */
const openCardsOf = (group: TrackerGroup): TrackerCard[] =>
  group.tasks.flatMap((task) => [task, ...task.followUps]).filter((card) => !card.done)

/**
 * День, которого карточка ждёт: срок позже сегодня; null - карточка - работа уже сейчас (срока нет,
 * он сегодня или прошёл, карточка в работе). Срок, который не читается датой, - тоже сейчас:
 * сказать, что он впереди, нечем.
 */
const waitingDayOf = (card: TrackerCard, today: number): number | null => {
  const day = card.due && !card.doing ? dueDayOf(card.due) : null

  return day !== null && day > today ? day : null
}

/**
 * Куда встать ряду: к первой колонке с работой на сейчас - невыполненной карточкой (задача или
 * продолжение) без срока, со сроком сегодня или просроченной; слева сделанное, дальше работа.
 * Карточка со сроком впереди (продолжение «через месяц», повтор, ушедший на следующий круг) ряд не
 * держит: иначе он стоял бы у неё неделями, а работа на сегодня оставалась за правым краем. Вся
 * невыполненная работа впереди - к колонке ближайшего срока (из равных - левая). Сделано всё - в
 * конец ряда, к последней колонке и месту новой. Карточек нет вовсе (новый поток, неделя с пустыми
 * днями) - в начало: сделанного, которое можно пролистать, нет, а работу в такой поток добавят
 * позже. today - местная полночь сегодня.
 */
export const rowStartOf = (flow: TrackerFlow, today: number): RowStart => {
  let next: { id: string; day: number } | null = null

  for (const group of flow.groups) {
    for (const card of openCardsOf(group)) {
      const day = waitingDayOf(card, today)

      if (day === null) return { kind: 'group', id: group.id }
      if (!next || day < next.day) next = { id: group.id, day }
    }
  }

  if (next) return { kind: 'group', id: next.id }

  return flow.groups.some((group) => group.tasks.length > 0) ? { kind: 'end' } : null
}

/** Цель ряда строкой: смена строки - работа в потоке переехала. */
export const rowStartKey = (start: RowStart): string =>
  start === null ? 'start' : start.kind === 'end' ? 'end' : `group:${start.id}`

/**
 * Левый край прокрутки для места wanted: начало колонки не правее wanted и не дальше конца
 * прокрутки max. Колонка у левого края ряда стоит целиком: иначе ряд у конца показывал обрезанную
 * слева колонку, и казалось, что он съехал. starts - начала колонок по порядку.
 */
export const columnAlignedLeft = (
  starts: readonly number[],
  wanted: number,
  max: number,
): number => {
  const limit = Math.min(wanted, max) + PIXEL_SLACK
  let left = 0

  for (const start of starts) {
    if (start <= limit) left = start
  }

  return Math.max(0, Math.min(left, max))
}

/** Видна ли колонка в ряду целиком при прокрутке left и видимой ширине width. */
export const spanInView = (span: RowSpan, left: number, width: number): boolean =>
  span.start >= left - PIXEL_SLACK && span.end <= left + width + PIXEL_SLACK
