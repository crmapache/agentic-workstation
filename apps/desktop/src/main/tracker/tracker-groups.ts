import type { TrackerTemplate } from '@shared/tracker'
import { dayTitle, dayGroupId, dayGroupOf } from '@shared/tracker-days'

import { rankBefore } from '../cloud/sync-rank'
import type { TrackerBook } from './tracker-book'
import type { TrackerRecord } from './tracker-records'
import { refOf, flagOf, textOf, valueOf } from './tracker-records'
import type { TrackerTree } from './tracker-tree'

/**
 * Места карточек (ADR 0289): колонка канбана или день недельного листа. Записи у дня нет, поэтому
 * всё, что принимает id группы, узнаёт её здесь, а не ищет запись group само.
 */

/** Шаблон листа; лист прежней версии IDE, ещё не переведённый healLists, - канбан. */
export const templateOf = (list: TrackerRecord): TrackerTemplate =>
  valueOf(list, 'template') === 'week' ? 'week' : 'board'

/**
 * Группа доски. holder - запись, на которую ссылается карточка (поле group): колонка или сам
 * недельный лист. date - день; null - карточки без срока; undefined - недельный лист без дня:
 * карточка встаёт на свой день.
 */
export type GroupPlace =
  | { kind: 'column'; id: string; holder: TrackerRecord }
  | { kind: 'day'; id: string; holder: TrackerRecord; date: string | null | undefined }

/**
 * Живая группа по её id: колонка, день или недельный лист; null - такой нет. Колонка прежней доски
 * под потоком (её неделя уже переведена) - не место: на доске её нет.
 */
export const groupOn = (tree: TrackerTree, id: string): GroupPlace | null => {
  const column = tree.alive(id, 'group')

  if (column && tree.alive(refOf(column, 'flow') ?? '', 'project'))
    return { kind: 'column', id, holder: column }

  const day = dayGroupOf(id)
  const list = tree.alive(day?.listId ?? id, 'project')

  return list && templateOf(list) === 'week'
    ? { kind: 'day', id, holder: list, date: day ? day.date : undefined }
    : null
}

/** Название группы: колонки - своё, дня - датой, недельного листа - листа. */
export const groupTitle = (place: GroupPlace): string =>
  place.kind === 'column' || place.date === undefined
    ? textOf(place.holder, 'title')
    : dayTitle(place.date)

/** id группы, в которой карточка стоит на доске. */
export const groupIdOf = (tree: TrackerTree, card: TrackerRecord): string => {
  const holder = refOf(card, 'group') ?? ''

  return tree.alive(holder, 'project') ? dayGroupId(holder, tree.dateOf(card)) : holder
}

/** Колонка сделанного у листа канбана; null - её нет, сделанное гаснет на своём месте. */
export const doneColumn = (tree: TrackerTree, listId: string): TrackerRecord | null =>
  tree.children(listId, 'group').find(({ record }) => flagOf(record, 'done'))?.record ?? null

/** Колонка для открытой карточки: откуда её закрыли, а нет такой - первая, где не сделанное. */
export const workColumn = (
  tree: TrackerTree,
  listId: string,
  card: TrackerRecord,
): TrackerRecord | null => {
  const open = tree.children(listId, 'group').filter(({ record }) => !flagOf(record, 'done'))

  return (open.find(({ id }) => id === refOf(card, 'cameFrom')) ?? open[0])?.record ?? null
}

/** Поставить карточку первой в колонку. */
const putFirst = (
  book: TrackerBook,
  tree: TrackerTree,
  card: TrackerRecord,
  column: string,
  extra: Record<string, unknown> = {},
) => {
  const tasks = tree.slots(column).filter((one) => one.id !== card.id)

  book.write(
    card.id,
    { group: column, rank: rankBefore(tasks, tasks[0]?.id ?? null), ...extra },
    true,
  )
}

/**
 * Галочка и колонка сделанного - одно и то же (ADR 0289): сделанная карточка переезжает в неё
 * первой (свежее - сверху) и помнит, откуда, а открытая снова - возвращается туда. На недельном
 * листе и на канбане без такой колонки её место прежнее, а вниз её ставит показ (boardOrder, ADR 0295).
 * Зовётся после записи отметки.
 */
export const followDone = (book: TrackerBook, tree: TrackerTree, card: TrackerRecord) => {
  const column = tree.alive(refOf(card, 'group') ?? '', 'group')
  const listId = column ? refOf(column, 'flow') : null
  const isDone = flagOf(card, 'done')

  if (!column || !listId || flagOf(column, 'done') === isDone) return

  if (isDone) {
    const target = doneColumn(tree, listId)

    if (target) putFirst(book, tree, card, target.id, { cameFrom: column.id })

    return
  }

  const target = workColumn(tree, listId, card)

  if (target) putFirst(book, tree, card, target.id)
}
