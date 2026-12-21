import type { TrackerCard, TrackerFlow, TrackerGroup } from '@shared/tracker'

import type { TrackerReveal } from '../tracker.types'
import { dueDayOf } from '../tracker.utils'
import type { RowSpan, RowStart, RowReveal } from './FlowSection.types'

/** Запас на дробные пиксели раскладки: край колонки на 840.4 - это ещё 840. */
const PIXEL_SLACK = 1

/**
 * Карточки колонки, которые держат ряд: невыполненные и сделанные, у которых остались открытые
 * пункты со сроком (ADR 0237) - ждём ответа, обещали проверить: это работа, хоть дело и сделано.
 */
const workCardsOf = (group: TrackerGroup): TrackerCard[] =>
  group.tasks.filter((card) => !card.done || card.checks.next !== null)

/**
 * День, которого карточка ждёт: позже сегодня; null - карточка - работа уже сейчас. Работа сейчас -
 * невыполненная без срока, со сроком сегодня или прошедшим, в работе - и любая, у которой пункт
 * пора проверить сегодня или он просрочен. Срок, который не читается датой, - тоже сейчас:
 * сказать, что он впереди, нечем. Срок карточки и срок пункта - разные: ждёт она ближайшего.
 */
const waitingDayOf = (card: TrackerCard, today: number): number | null => {
  const check = card.checks.next ? dueDayOf(card.checks.next) : null

  if (check !== null && check <= today) return null
  if (card.done) return check

  const day = card.due && !card.doing ? dueDayOf(card.due) : null

  if (day === null || day <= today) return null

  return check === null ? day : Math.min(day, check)
}

/**
 * Куда встать ряду: к первой колонке с работой на сейчас - невыполненной карточкой (задача или
 * продолжение) без срока, со сроком сегодня или просроченной, или карточкой с пунктом к проверке
 * сегодня или просроченным (ADR 0237); слева сделанное, дальше работа.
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
    for (const card of workCardsOf(group)) {
      const day = waitingDayOf(card, today)

      if (day === null) return { kind: 'group', id: group.id }
      if (!next || day < next.day) next = { id: group.id, day }
    }
  }

  if (next) return { kind: 'group', id: next.id }

  return flow.groups.some((group) => group.tasks.length > 0) ? { kind: 'end' } : null
}

/** Колонка потока с карточкой, которую просят показать; карточка не из него - null. */
export const revealIn = (flow: TrackerFlow, request: TrackerReveal | null): RowReveal | null => {
  const group =
    request && flow.groups.find((one) => one.tasks.some((card) => card.id === request.cardId))

  return group ? { groupId: group.id, request } : null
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
