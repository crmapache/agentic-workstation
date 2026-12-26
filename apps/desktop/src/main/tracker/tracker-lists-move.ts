import { createHash } from 'node:crypto'

import { TRACKER_LIMITS } from '@shared/tracker'
import { dayTitle } from '@shared/tracker-days'
import { dayNumber } from '@shared/tracker-repeat'

import { stampsOf } from '../cloud/sync-records'
import type { TrackerBook } from './tracker-book'
import { dayInTitle, saysOnlyDates } from './tracker-day-titles'
import { templateOf } from './tracker-groups'
import type { TrackerRecord } from './tracker-records'
import { flagOf, textOf, isAlive, valueOf, dueDateOf } from './tracker-records'
import type { Ranked, TrackerTree } from './tracker-tree'

/**
 * Перевод одного потока прежней доски в лист (ADR 0289): что с карточками и колонками делает
 * недельный лист, что - канбан, и под каким id заводится новый лист. Когда переводить и в какой
 * лист - tracker-lists-heal.ts.
 */

export type Heal = { book: TrackerBook; tree: TrackerTree }

export type ListKind = 'week' | 'board'

/** Названия колонки сделанного целиком: «Готово к ревью» - работа, а не сделанное. */
const DONE_TITLES = new Set(
  `done closed complete completed finished закрыто закрыта закрыты закрытые сделано сделаны
   сделанные готово готовы готовые выполнено выполнены выполненные завершено завершены завершённые
   завершенные hecho hechos cerrado cerrados completado completados terminado terminados`.split(
    /\s+/,
  ),
)

const isDoneTitle = (title: string): boolean =>
  DONE_TITLES.has(title.toLocaleLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''))

/** id листа, который выводится из записи: два компьютера заведут один и тот же. */
const derivedId = (sourceId: string, kind: ListKind): string => {
  const hash = createHash('sha256').update(`aw-tracker-list:${kind}:${sourceId}`).digest('hex')

  // Вид UUID (версия 8 - своя схема): id записей везде такие.
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`
}

/** Свободный или уже годный id: удалённый человеком лист новым карточкам не дом, берётся следующий. */
export const listIdFrom = (book: TrackerBook, sourceId: string, kind: ListKind): string => {
  let id = derivedId(sourceId, kind)

  for (let taken = book.get(id); taken; taken = book.get(id)) {
    if (isAlive(taken) && templateOf(taken) === kind) break

    id = derivedId(id, kind)
  }

  return id
}

/** Когда запись завели: самая ранняя отметка её полей. */
const createdAt = (record: TrackerRecord): number => {
  const [first = ''] = stampsOf(record).sort()
  const ms = parseInt(first.split('.')[0] ?? '', 36)

  return Number.isFinite(ms) ? ms : 0
}

/** День колонки: поле day (ADR 0181), а у колонок старше него - название. */
const dayOf = (column: TrackerRecord): string | null => {
  const day = valueOf(column, 'day')

  return typeof day === 'string' && dayNumber(day) !== null
    ? day
    : dayInTitle(textOf(column, 'title'), createdAt(column))
}

/** Поток недели: дней среди колонок больше половины («Разное» рядом с днями недели не мешает). */
export const isWeek = (columns: readonly Ranked[]): boolean =>
  columns.filter(({ record }) => dayOf(record) !== null).length * 2 > columns.length

/** Дописать текст записи, не затирая прежний; повтор и лишнее за потолком длины не пишутся. */
const appended = (text: string, more: string): string | null => {
  const next = [text, more].filter(Boolean).join('\n\n')

  return !more || text.includes(more) || next.length > TRACKER_LIMITS.description ? null : next
}

/** Название колонки, которой на листе больше нет, - карточке: подзаголовком, а он занят - в описание. */
const keptColumn = (card: TrackerRecord, title: string): Record<string, string> => {
  const subtitle = textOf(card, 'subtitle')

  if (!title || subtitle === title) return {}
  if (!subtitle) return { subtitle: title }

  const description = appended(textOf(card, 'description'), `Column: ${title}`)

  return description === null ? {} : { description }
}

/**
 * Карточки потока недели - в недельный лист: держатся за него своим сроком, а без срока получают
 * день колонки. Без срока остаются карточки колонки, которая не день, и карточки с несделанным
 * сценарием: срок, которого человек не ставил, запустил бы его сам. Колонки остаются как были,
 * пустыми: прежняя версия IDE на другом компьютере считает удалёнными и карточки удалённой колонки.
 */
export const toWeek = ({ book, tree }: Heal, columns: readonly Ranked[], listId: string) => {
  let changed = false

  for (const column of columns) {
    const day = dayOf(column.record)

    for (const { record } of tree.children(column.id, 'card')) {
      const due = dueDateOf(record)
      const runs = Boolean(valueOf(record, 'scenario')) && !flagOf(record, 'done')
      const date = due ?? (runs ? null : day)
      const isMoved = book.convert(record.id, {
        group: listId,
        ...(due === null && date !== null && { due: { date, time: null } }),
        // Правило, скрытое без срока, с новым сроком не оживает: человек видел «Does not repeat».
        ...(due === null && valueOf(record, 'repeat') ? { repeat: null } : {}),
        ...((day === null || date === null) && keptColumn(record, textOf(column.record, 'title'))),
      })

      changed = isMoved || changed
    }
  }

  return changed
}

/** Подзаголовки недели и её колонок - строками в описание листа; одни даты («Неделя 7-13 декабря») не нужны. */
export const keepWeekWords = (
  { book }: Heal,
  flow: Ranked,
  columns: readonly Ranked[],
  listId: string,
) => {
  const list = book.get(listId)
  const words = [flow, ...columns].flatMap(({ record }) => {
    const text = textOf(record, 'subtitle')
    const day = record.kind === 'group' ? dayOf(record) : null

    return !text || saysOnlyDates(text)
      ? []
      : [`${day === null ? textOf(record, 'title') : dayTitle(day)}: ${text}`]
  })
  const description = list && appended(textOf(list, 'description'), words.join('\n'))

  if (description) book.convert(listId, { description })
}

/**
 * Колонки потока - в канбан, на тех же местах. from помнит поток: по нему колонку находит свой лист,
 * если встречный перевод другого компьютера положил её на недельный. Колонку сделанного узнают один
 * раз, при первом переводе: дальше её выбирает человек.
 */
export const toBoard = (
  { book, tree }: Heal,
  columns: readonly Ranked[],
  target: { listId: string; from: string; isFirst: boolean },
) => {
  const done = columns.findLast(
    ({ id, record }) =>
      isDoneTitle(textOf(record, 'title')) &&
      tree.children(id, 'card').every((card) => flagOf(card.record, 'done')),
  )
  let changed = false

  for (const { id } of columns) {
    const isMoved = book.convert(id, {
      flow: target.listId,
      from: target.from,
      ...(target.isFirst && { done: id === done?.id }),
    })

    changed = isMoved || changed
  }

  return changed
}
