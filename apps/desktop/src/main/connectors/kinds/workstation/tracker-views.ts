import type {
  TrackerDue,
  TrackerCard,
  TrackerFlow,
  TrackerBoard,
  TrackerGroup,
  TrackerCardRef,
  TrackerProject,
  TrackerArchived,
  TrackerObstacle,
  TrackerScenario,
} from '@shared/tracker'
import { cardLink, groupLink } from '@shared/tracker-link'

import { checksView } from './tracker-comment-views'
import { repeatView, autoRunView } from './tracker-repeat-args'
import { timeOf } from './workstation-args'

/**
 * Доска трекера для модели (ADR 0101): пустое не пишется - доска большая, а модель читает её
 * целиком. Ключи - как аргументы инструментов (scenario_id, queue_id): что прочла, то и пишет.
 */

/** Срок так же, как его принимают инструменты: «2026-11-21» или «2026-11-21 09:30». */
export const dueText = (due: TrackerDue): string =>
  due.time ? `${due.date} ${due.time}` : due.date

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

export const cardView = (card: TrackerCard) => ({
  id: card.id,
  ...(card.number !== null && { number: card.number }),
  title: card.title,
  ...(card.subtitle && { subtitle: card.subtitle }),
  ...(card.description && { description: card.description }),
  ...(card.due && { due: dueText(card.due) }),
  ...(card.repeat && { repeat: repeatView(card.repeat) }),
  priority: card.priority,
  ...(card.doing && { in_progress: true }),
  ...(card.done && { done: true }),
  ...(card.blockers.length > 0 && { waits_for: card.blockers.map(refView) }),
  ...(card.obstacles.length > 0 && { obstacles: card.obstacles.map(obstacleView) }),
  ...(card.blocked && { blocked: true }),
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

const groupView = (group: TrackerGroup) => ({
  id: group.id,
  title: group.title,
  ...(group.subtitle && { subtitle: group.subtitle }),
  ...(group.day && { day: group.day }),
  tasks: group.tasks.map(cardView),
})

const flowView = (flow: TrackerFlow) => ({
  id: flow.id,
  title: flow.title,
  ...(flow.subtitle && { subtitle: flow.subtitle }),
  groups: flow.groups.map(groupView),
})

export const projectView = (project: TrackerProject) => ({
  id: project.id,
  title: project.title,
  ...(project.description && { description: project.description }),
  flows: project.flows.map(flowView),
})

export const archivedView = (project: TrackerArchived) => ({
  id: project.id,
  title: project.title,
  ...(project.description && { description: project.description }),
  archived_at: timeOf(project.archivedAt),
  purge_at: timeOf(project.purgeAt),
})

/** Доска целиком или один проект трекера (onlyId). */
export const boardView = (board: TrackerBoard, onlyId?: string) => {
  const archived = board.archived.filter((one) => !onlyId || one.id === onlyId)

  return {
    project_path: board.projectPath,
    tracker_projects: board.projects.filter((one) => !onlyId || one.id === onlyId).map(projectView),
    ...(archived.length > 0 && { archived: archived.map(archivedView) }),
  }
}

/** Где на доске лежит запись: её вид и родитель. */
export type Spot = { view: unknown; parentId: string | null }

type Row = { flow: TrackerFlow; projectId: string }

const flowsOf = (board: TrackerBoard): Row[] =>
  board.projects.flatMap((project) =>
    project.flows.map((flow) => ({ flow, projectId: project.id })),
  )

const groupsOf = (board: TrackerBoard) =>
  flowsOf(board).flatMap(({ flow }) => flow.groups.map((group) => ({ group, flowId: flow.id })))

const tasksOf = (board: TrackerBoard) =>
  groupsOf(board).flatMap(({ group }) => group.tasks.map((task) => ({ task, groupId: group.id })))

/** Все карточки открытой части доски. */
export const cardsOf = (board: TrackerBoard): TrackerCard[] =>
  tasksOf(board).map(({ task }) => task)

/** Запись на открытой части доски (архив не смотрится); null - её там нет. */
export const locate = (board: TrackerBoard, id: string): Spot | null => {
  const project = board.projects.find((one) => one.id === id)
  const flow = flowsOf(board).find((one) => one.flow.id === id)
  const group = groupsOf(board).find((one) => one.group.id === id)
  const card = tasksOf(board).find(({ task }) => task.id === id)

  if (project) return { view: projectView(project), parentId: null }
  if (flow) return { view: flowView(flow.flow), parentId: flow.projectId }
  if (group) return { view: groupView(group.group), parentId: group.flowId }

  return card ? { view: cardView(card.task), parentId: card.groupId } : null
}

const placedTasks = (board: TrackerBoard) =>
  board.projects.flatMap((project) =>
    project.flows.flatMap((flow) =>
      flow.groups.flatMap((group) => group.tasks.map((task) => ({ project, flow, group, task }))),
    ),
  )

const titled = (one: { id: string; title: string }) => ({ id: one.id, title: one.title })

/**
 * Одна карточка по ссылке из чата (tracker_card, ADR 0113): сама карточка с теми, кто её ждёт
 * (ADR 0230), где лежит и ссылка. Путь проекта - чтобы правка карточки из чужого проекта назвала
 * её доску. null - на открытой части доски её нет.
 */
export const cardPlaceView = (board: TrackerBoard, id: string) => {
  const spot = placedTasks(board).find(({ task }) => task.id === id)

  if (!spot) return null

  return {
    ...cardView(spot.task),
    ...(spot.task.unblocks.length > 0 && { waited_by: spot.task.unblocks.map(refView) }),
    link: cardLink(id),
    project_path: board.projectPath,
    tracker_project: titled(spot.project),
    flow: titled(spot.flow),
    group: titled(spot.group),
  }
}

/**
 * Группа по ссылке из чата (tracker_group, ADR 0230): человек тянет в чат шапку группы, и это
 * ссылка на все её задачи сразу. Задачи с их ссылками, где лежит группа и её ссылка.
 */
export const groupPlaceView = (board: TrackerBoard, id: string) => {
  const spot = board.projects
    .flatMap((project) =>
      project.flows.flatMap((flow) => flow.groups.map((group) => ({ project, flow, group }))),
    )
    .find(({ group }) => group.id === id)

  if (!spot) return null

  return {
    ...groupView(spot.group),
    tasks: spot.group.tasks.map((task) => ({ ...cardView(task), link: cardLink(task.id) })),
    link: groupLink(id),
    project_path: board.projectPath,
    tracker_project: titled(spot.project),
    flow: titled(spot.flow),
  }
}

/** Куда встаёт запись: вкладки, потоки проекта, группы потока, задачи группы. */
export type Slot = { kind: 'project' } | { kind: 'flow' | 'group' | 'task'; parentId: string }

const ids = (list: readonly { id: string }[]) => list.map((one) => one.id)

/** id по порядку в месте на открытой доске; null - такого места там нет. */
export const slotOrder = (board: TrackerBoard, slot: Slot): string[] | null => {
  switch (slot.kind) {
    case 'project':
      return ids(board.projects)
    case 'flow': {
      const project = board.projects.find((one) => one.id === slot.parentId)

      return project ? ids(project.flows) : null
    }
    case 'group': {
      const row = flowsOf(board).find((one) => one.flow.id === slot.parentId)

      return row ? ids(row.flow.groups) : null
    }
    case 'task': {
      const row = groupsOf(board).find((one) => one.group.id === slot.parentId)

      return row ? ids(row.group.tasks) : null
    }
  }
}
