import { rankBetween } from '../cloud/sync-rank'
import type { TrackerBook } from './tracker-book'
import { templateOf } from './tracker-groups'
import type { Heal, ListKind } from './tracker-lists-move'
import { isWeek, toWeek, toBoard, listIdFrom, keepWeekWords } from './tracker-lists-move'
import type { TrackerRecord } from './tracker-records'
import { refOf, textOf, isAlive, valueOf, numberOf } from './tracker-records'
import type { Ranked } from './tracker-tree'
import { TrackerTree } from './tracker-tree'

/**
 * Доски прежних версий IDE - в листы с шаблонами (ADR 0289). Прежде проект трекера держал потоки, а
 * поток - группы колонками; недели велись потоком на неделю с колонкой на день. Теперь вкладка -
 * лист: недели проекта сходятся в один недельный лист (он остаётся на месте проекта), каждый другой
 * поток становится канбаном со своими колонками.
 *
 * Перевод ничего не удаляет: поток и его колонки-дни остаются записями, которых новая доска не
 * показывает. Прежняя версия IDE на другом компьютере удаляет живую карточку под удалённой колонкой
 * (healOrphans), а перевод едет в облако пачками, - отметка удаления стоила бы карточек. Поэтому же
 * он идёт после каждой перемены: карточку, которую прежняя версия положит в старую колонку, лист
 * заберёт к себе.
 *
 * Перевод - не правка человека (SyncBook.convert): он уступает любой настоящей правке, а два
 * компьютера переводят одну доску одинаково. Разошлись всё же (одна копия была устаревшей) - settle
 * сводит: карточка и колонка на листе чужого шаблона не видны нигде.
 */

/** Лист, в который поток уже переведён; удалённый и ещё не приехавший - не в счёт. */
const listOf = (book: TrackerBook, flow: TrackerRecord): TrackerRecord | null => {
  const list = book.get(refOf(flow, 'list') ?? '')

  return list && isAlive(list) ? list : null
}

/** Завести лист рядом с листом проекта: сразу за ним и за теми, что завели из него до этого. */
const adoptList = (
  { book, tree }: Heal,
  project: TrackerRecord,
  id: string,
  values: { title: string; description: string; template: ListKind },
  source: TrackerRecord,
) => {
  if (book.get(id)) return

  const spaceId = refOf(project, 'space') ?? ''
  const own = tree
    .children(project.id, 'flow')
    .flatMap(({ record }) => listOf(book, record) ?? [])
    .map((list) => textOf(list, 'rank'))
  const after = [textOf(project, 'rank'), ...own].sort().at(-1) ?? null
  const next = tree.children(spaceId, 'project').find((one) => after !== null && one.rank > after)

  book.adopt(
    'project',
    id,
    { space: spaceId, ...values, rank: rankBetween(after, next?.rank ?? null), archivedAt: null },
    source.id,
  )
}

/** Место проекта ещё не занял ни один канбан: первый поток встаёт на него. */
const isVacant = ({ book, tree }: Heal, project: TrackerRecord): boolean =>
  templateOf(project) === 'board' &&
  tree.children(project.id, 'group').length === 0 &&
  tree.children(project.id, 'flow').every(({ record }) => listOf(book, record)?.id !== project.id)

/** Лист для потока, у которого своего ещё нет: место проекта или новый рядом. */
const listFor = (heal: Heal, project: TrackerRecord, flow: Ranked, kind: ListKind): string => {
  if (kind === 'week' ? templateOf(project) === 'week' : isVacant(heal, project)) return project.id

  const source = kind === 'week' ? project : flow.record
  const id = listIdFrom(heal.book, source.id, kind)

  adoptList(
    heal,
    project,
    id,
    {
      title: textOf(source, 'title'),
      description: kind === 'week' ? '' : textOf(flow.record, 'subtitle'),
      template: kind,
    },
    flow.record,
  )

  return id
}

/** Канбан на месте проекта остаётся под его именем, а имя потока уходит в описание листа. */
const keepFlowName = ({ book }: Heal, project: TrackerRecord, flow: Ranked) => {
  const about = [textOf(flow.record, 'title'), textOf(flow.record, 'subtitle')]
    .filter((text) => text && text !== textOf(project, 'title'))
    .join(': ')
  const description = [textOf(project, 'description'), about].filter(Boolean).join('\n\n')

  if (about) book.convert(project.id, { description })
}

/**
 * Поток - в свой лист. Без колонок он ещё не доска: их могли не довезти. Переведённый смотрят
 * снова: прежняя версия IDE на другом компьютере кладёт новое по-старому. Чем его читать, решает
 * лист, а не колонки, - колонка на недельном листе не была бы видна.
 */
const healFlow = (heal: Heal, project: TrackerRecord, flow: Ranked): boolean => {
  const { book, tree } = heal
  const columns = tree.children(flow.id, 'group')
  const known = listOf(book, flow.record)
  const kind = known ? templateOf(known) : isWeek(columns) ? 'week' : 'board'
  const isFirst = refOf(flow.record, 'list') === null
  const hasWork = kind === 'board' || columns.some(({ id }) => tree.children(id, 'card').length > 0)

  if (columns.length === 0 || (!isFirst && !hasWork)) return false

  const listId = known?.id ?? listFor(heal, project, flow, kind)

  if (isFirst && kind === 'week') keepWeekWords(heal, flow, columns, listId)
  if (isFirst && kind === 'board' && listId === project.id) keepFlowName(heal, project, flow)

  const isMoved =
    kind === 'week'
      ? toWeek(heal, columns, listId)
      : toBoard(heal, columns, { listId, from: flow.id, isFirst })

  return book.convert(flow.id, { list: listId }) || isMoved
}

/** Каким листом станет проект прежней доски; null - потоков с колонками ещё нет. */
const kindOf = (tree: TrackerTree, project: TrackerRecord): ListKind | null => {
  const flows = tree
    .children(project.id, 'flow')
    .map((flow) => tree.children(flow.id, 'group'))
    .filter((columns) => columns.length > 0)

  return flows.length === 0 ? null : flows.some(isWeek) ? 'week' : 'board'
}

/**
 * Свести разошедшееся: карточки прямо на листе бывают только у недельного, а колонка на недельном
 * листе уходит на свой канбан - туда же, куда её перевёл бы другой компьютер.
 */
const settle = (heal: Heal, project: TrackerRecord): boolean => {
  const { book, tree } = heal
  let changed = false

  if (templateOf(project) === 'board' && tree.children(project.id, 'card').length > 0)
    changed = book.convert(project.id, { template: 'week' })

  if (templateOf(project) === 'board') return changed

  for (const column of tree.children(project.id, 'group')) {
    const flow = book.get(refOf(column.record, 'from') ?? '')
    const id = listIdFrom(book, flow?.id ?? project.id, 'board')

    adoptList(
      heal,
      project,
      id,
      { title: textOf(flow ?? project, 'title'), description: '', template: 'board' },
      flow ?? project,
    )
    changed = book.convert(column.id, { flow: id }) || changed
  }

  return changed
}

const isFlow = (record: TrackerRecord): boolean => record.kind === 'flow' && isAlive(record)

/** Есть ли на досках непереведённые потоки: перед первым переводом книга сохраняется копией. */
export const hasFlows = (book: TrackerBook): boolean =>
  book.records().some((record) => isFlow(record) && refOf(record, 'list') === null)

/**
 * Перевести доски прежних версий в листы. Архивный проект ждёт возвращения: переведённый, он разошёлся
 * бы на листы, и вернулся бы только один. Возвращает, поменялось ли что-то.
 */
export const healLists = (book: TrackerBook): boolean => {
  const records = book.records()

  if (!records.some(isFlow)) return false

  const heal = { book, tree: new TrackerTree(records) }
  let changed = false

  for (const project of heal.tree.all('project')) {
    if (!isAlive(project) || numberOf(project, 'archivedAt') !== null) continue

    const isNew = valueOf(project, 'template') === undefined
    const template = isNew ? kindOf(heal.tree, project) : null

    if (template) changed = book.convert(project.id, { template }) || changed

    for (const flow of heal.tree.children(project.id, 'flow'))
      changed = healFlow(heal, project, flow) || changed

    changed = settle(heal, project) || changed
  }

  if (changed) book.commit()

  return changed
}
