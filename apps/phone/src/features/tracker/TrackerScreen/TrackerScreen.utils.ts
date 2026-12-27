import type {
  TrackerFlowWire,
  TrackerBoardWire,
  TrackerGroupWire,
  TrackerProjectWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'
import { taskDay } from '@agentic-workstation/remote-protocol/tracker-attention'

/** Поток на доске и его проект трекера. */
export type PickedFlow = { project: TrackerProjectWire; flow: TrackerFlowWire }

/**
 * Какой поток открыть: выбранный раньше, если он ещё есть; иначе тот, где колонка сегодняшнего
 * дня (неделя с колонками по дням); иначе тот, где открытая карточка со сроком на сегодня (у
 * колонок, заведённых до дней в колонках, дня нет, а сроки есть); иначе первый поток первого
 * проекта. Потоков нет - null.
 */
export const pickFlow = (
  board: TrackerBoardWire,
  today: string,
  picked: string | undefined,
): PickedFlow | null => {
  const all = board.projects.flatMap((project) => project.flows.map((flow) => ({ project, flow })))

  return (
    all.find(({ flow }) => flow.id === picked) ??
    all.find(({ flow }) => flow.groups.some((group) => group.day === today)) ??
    all.find(({ flow }) => flow.groups.some((group) => dueToday(group, today))) ??
    all[0] ??
    null
  )
}

const dueToday = (group: TrackerGroupWire, today: string) =>
  group.cards.some((card) => !card.done && taskDay(card)?.date === today)

/**
 * Колонка «сегодня» потока: колонка сегодняшнего дня, а у колонок без дня - первая, где открытая
 * карточка со сроком на сегодня. Доска открывается на ней; null - такой нет.
 */
export const todayGroupOf = (flow: TrackerFlowWire, today: string): string | null =>
  (
    flow.groups.find((group) => group.day === today) ??
    flow.groups.find((group) => dueToday(group, today))
  )?.id ?? null

/** Открытых карточек потока - число на его плашке. */
export const openInFlow = (flow: TrackerFlowWire): number =>
  flow.groups.reduce((sum, group) => sum + group.cards.filter((card) => !card.done).length, 0)
