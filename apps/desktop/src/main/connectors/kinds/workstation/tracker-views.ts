import type {
  TrackerDue,
  TrackerCard,
  TrackerList,
  TrackerBoard,
  TrackerGroup,
  TrackerCardRef,
  TrackerArchived,
  TrackerObstacle,
  TrackerScenario,
} from '@shared/tracker'
import { dayGroupOf } from '@shared/tracker-days'
import { cardLink, groupLink } from '@shared/tracker-link'
import { dueKey } from '@shared/tracker-repeat'

import { checksView } from './tracker-comment-views'
import { repeatView, autoRunView } from './tracker-repeat-args'
import { subtaskList, subtasksBrief } from './tracker-subtask-views'
import { timeOf } from './workstation-args'

/**
 * Доска трекера для модели (ADR 0101): пустое не пишется - доска большая, а модель читает её
 * целиком. Ключи - как аргументы инструментов (scenario_id, queue_id): что прочла, то и пишет.
 */

/** Срок так же, как его принимают инструменты: «2026-11-21» или «2026-11-21 09:30». */
export const dueText = (due: TrackerDue): string => dueKey(due)

/** Подзадачи: счётом - на доске, где карточек сотни, целиком - где карточку читают и правят. */
type SubtasksAs = typeof subtasksBrief | typeof subtaskList

const scenarioView = (scenario: TrackerScenario) => ({
  scenario_id: scenario.scenarioId,
  scope: scenario.scope,
  ...(scenario.provider && { provider: scenario.provider }),
  ...(Object.keys(scenario.inputs).length > 0 && { inputs: scenario.inputs }),
})

/** Связанная карточка: id, номер и заголовок; done - только когда ждать её уже не надо. */
const refView = (ref: TrackerCardRef) => ({
  id: ref.id,
  ...(ref.number !== null && { number: ref.number }),
  title: ref.title,
  ...(ref.done && { done: true }),
})

/** Обстоятельство (ADR 0274): модель узнаёт его по тексту, поэтому id ей не показан. */
const obstacleView = (obstacle: TrackerObstacle) => ({
  text: obstacle.text,
  ...(obstacle.done && { done: true }),
})

export const cardView = (card: TrackerCard, subtasks: SubtasksAs = subtasksBrief) => ({
  id: card.id,
  ...(card.number !== null && { number: card.number }),
  title: card.title,
  ...(card.subtitle && { subtitle: card.subtitle }),
  ...(card.description && { description: card.description }),
  ...(card.due && { due: dueText(card.due) }),
  // День на недельном листе, когда он не срок: карточка стоит по ближайшей подзадаче (ADR 0296).
  ...(card.day && card.day.date !== card.due?.date && { day: card.day.date }),
  ...(card.repeat && { repeat: repeatView(card.repeat) }),
  priority: card.priority,
  ...(card.doing && { in_progress: true }),
  ...(card.done && { done: true }),
  ...(card.blockers.length > 0 && { waits_for: card.blockers.map(refView) }),
  ...(card.obstacles.length > 0 && { obstacles: card.obstacles.map(obstacleView) }),
  ...(card.blocked && { blocked: true }),
  ...subtasks(card.subtasks),
  ...(card.scenario && { scenario: scenarioView(card.scenario) }),
  ...autoRunView(card),
  ...(card.run && {
    run: { state: card.run.state, queue_id: card.run.queueId, item_id: card.run.itemId },
  }),
  ...(card.lock && { locked: card.lock }),
  // Лог карточки (ADR 0236) читает tracker_card; на доске - только сколько его и открытые пункты
  // со сроком (ADR 0237): сводка дня видит просроченное, не открывая карточки.
  ...(card.comments > 0 && { comment_count: card.comments }),
  ...checksView(card.checks),
})

/** Сколько сделанных карточек колонки сделанного видно без history: свежие сверху. */
const DONE_SHOWN = 20

/**
 * Что показать без истории: у дня прошлых недель - только несделанное, у колонки сделанного - её
 * начало. Иначе недельный лист и колонка Done растут вечно, и модель читала бы их целиком каждый
 * день ради сегодняшней работы.
 */
const shownTasks = (group: TrackerGroup, monday: string | null): TrackerCard[] => {
  if (monday === null) return group.tasks
  if (group.day !== null && group.day < monday) return group.tasks.filter((card) => !card.done)

  return group.done ? group.tasks.slice(0, DONE_SHOWN) : group.tasks
}

const groupView = (group: TrackerGroup, monday: string | null = null) => {
  const tasks = shownTasks(group, monday)
  const hidden = group.tasks.length - tasks.length

  return {
    id: group.id,
    ...(group.day ? { day: group.day } : { title: group.title }),
    ...(group.subtitle && { subtitle: group.subtitle }),
    ...(group.done && { done_column: true }),
    tasks: tasks.map((card) => cardView(card)),
    ...(hidden > 0 && { hidden_done: hidden }),
  }
}

/** Лист; monday - понедельник этой недели: история спрятана, null - показать всё. */
export const listView = (list: TrackerList, monday: string | null = null) => {
  const groups = list.groups.map((group) => groupView(group, monday))
  // Прошедшие дни без несделанного - одним числом, а не десятками пустых строк.
  const past = groups.filter((one) => one.tasks.length === 0 && 'day' in one)
  const hidden = past.reduce((sum, one) => sum + (one.hidden_done ?? 0), 0)

  return {
    id: list.id,
    title: list.title,
    ...(list.description && { description: list.description }),
    template: list.template,
    groups: groups.filter((one) => !past.includes(one)),
    ...(hidden > 0 && { hidden_done: hidden }),
  }
}

export const archivedView = (list: TrackerArchived) => ({
  id: list.id,
  title: list.title,
  ...(list.description && { description: list.description }),
  template: list.template,
  archived_at: timeOf(list.archivedAt),
  purge_at: timeOf(list.purgeAt),
})

/** Доска целиком или один её лист (onlyId); monday - без истории, null - с ней. */
export const boardView = (board: TrackerBoard, onlyId?: string, monday: string | null = null) => {
  const archived = board.archived.filter((one) => !onlyId || one.id === onlyId)

  return {
    project_path: board.projectPath,
    lists: board.lists
      .filter((one) => !onlyId || one.id === onlyId)
      .map((list) => listView(list, monday)),
    ...(archived.length > 0 && { archived: archived.map(archivedView) }),
  }
}

/** Где на доске лежит запись: её вид и родитель. */
export type Spot = { view: unknown; parentId: string | null }

const groupsOf = (board: TrackerBoard) =>
  board.lists.flatMap((list) => list.groups.map((group) => ({ list, group })))

const tasksOf = (board: TrackerBoard) =>
  groupsOf(board).flatMap(({ list, group }) => group.tasks.map((task) => ({ list, group, task })))

/** Все карточки открытой части доски. */
export const cardsOf = (board: TrackerBoard): TrackerCard[] =>
  tasksOf(board).map(({ task }) => task)

/** Запись на открытой части доски (архив не смотрится); null - её там нет. */
export const locate = (board: TrackerBoard, id: string): Spot | null => {
  const list = board.lists.find((one) => one.id === id)
  const group = groupsOf(board).find((one) => one.group.id === id)
  const card = tasksOf(board).find(({ task }) => task.id === id)

  if (list) return { view: listView(list), parentId: null }
  if (group) return { view: groupView(group.group), parentId: group.list.id }

  return card ? { view: cardView(card.task, subtaskList), parentId: card.group.id } : null
}

const titled = (one: { id: string; title: string }) => ({ id: one.id, title: one.title })

/**
 * Одна карточка по ссылке из чата (tracker_card, ADR 0113): сама карточка с теми, кто её ждёт
 * (ADR 0230), где лежит и ссылка. Путь проекта - чтобы правка карточки из чужого проекта назвала
 * её доску. null - на открытой части доски её нет.
 */
export const cardPlaceView = (board: TrackerBoard, id: string) => {
  const spot = tasksOf(board).find(({ task }) => task.id === id)

  if (!spot) return null

  return {
    ...cardView(spot.task, subtaskList),
    ...(spot.task.unblocks.length > 0 && { waited_by: spot.task.unblocks.map(refView) }),
    link: cardLink(id),
    project_path: board.projectPath,
    list: titled(spot.list),
    group: titled(spot.group),
  }
}

/**
 * Группа по ссылке из чата (tracker_group, ADR 0230): человек тянет в чат шапку группы, и это
 * ссылка на все её задачи сразу. Задачи с их ссылками, где лежит группа и её ссылка.
 */
export const groupPlaceView = (board: TrackerBoard, id: string) => {
  const spot = groupsOf(board).find(({ group }) => group.id === id)

  if (!spot) return null

  return {
    ...groupView(spot.group),
    tasks: spot.group.tasks.map((task) => ({
      ...cardView(task, subtaskList),
      link: cardLink(task.id),
    })),
    link: groupLink(id),
    project_path: board.projectPath,
    list: titled(spot.list),
  }
}

/** Куда встаёт запись: вкладки, колонки канбана, задачи группы. */
export type Slot = { kind: 'list' } | { kind: 'group' | 'task'; parentId: string }

const ids = (list: readonly { id: string }[]) => list.map((one) => one.id)

/**
 * id по порядку в месте на открытой доске; null - такого места там нет. День недельного листа есть
 * всегда, даже пустой: доска показывает только дни, где что-то стоит. Сам недельный лист - место без
 * порядка: день карточке даёт её срок.
 */
export const slotOrder = (board: TrackerBoard, slot: Slot): string[] | null => {
  if (slot.kind === 'list') return ids(board.lists)

  if (slot.kind === 'group') {
    const list = board.lists.find((one) => one.id === slot.parentId)

    return list ? ids(list.groups) : null
  }

  const group = groupsOf(board).find((one) => one.group.id === slot.parentId)?.group

  if (group) return ids(group.tasks)

  const listId = dayGroupOf(slot.parentId)?.listId ?? slot.parentId

  return board.lists.some((one) => one.id === listId && one.template === 'week') ? [] : null
}
