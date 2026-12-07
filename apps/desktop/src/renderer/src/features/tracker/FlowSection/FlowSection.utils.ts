import type { TrackerFlow } from '@shared/tracker'

import type { RowSpan, RowStart } from './FlowSection.types'

/** Запас на дробные пиксели раскладки: край колонки на 840.4 - это ещё 840. */
const PIXEL_SLACK = 1

/**
 * Куда встать ряду: к первой колонке, где есть невыполненная карточка (задача или продолжение), -
 * слева сделанное, дальше работа. Сделано всё - в конец ряда, к последней колонке и месту новой.
 * Карточек нет вовсе (новый поток, неделя с пустыми днями) - в начало: сделанного, которое можно
 * пролистать, нет, а работу в такой поток добавят позже.
 */
export const rowStartOf = (flow: TrackerFlow): RowStart => {
  const open = flow.groups.find((group) =>
    group.tasks.some((task) => !task.done || task.followUps.some((card) => !card.done)),
  )

  if (open) return { kind: 'group', id: open.id }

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
