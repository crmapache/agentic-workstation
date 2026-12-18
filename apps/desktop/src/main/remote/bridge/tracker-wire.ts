import type { TrackerCard, TrackerBoard, TrackerCardRef } from '@shared/tracker'

import type {
  TrackerRefWire,
  ClockFormatWire,
  TrackerCardWire,
  TrackerFlowWire,
  TrackerTaskWire,
  TrackerBoardWire,
  TrackerPlaceWire,
  TrackerTasksWire,
  TrackerCardSummaryWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import type { Redact } from './fit'
import { asIs, sizeOf, fitValue, redactStrings } from './fit'
import { READ_BUDGET } from './reads-fit'

/**
 * Доска, карточка и задачи трекера телефону (ADR 0232). Только то, что видно на доске окна: поля
 * сценария карточки (ответы на его вопросы) и отметка запуска в срок остаются в IDE.
 */

/** Карточка строкой списка: номер, заголовок, метки; кого ждёт - номерами несделанных. */
export const cardSummary = (card: TrackerCard): TrackerCardSummaryWire => ({
  id: card.id,
  number: card.number,
  title: card.title,
  subtitle: card.subtitle,
  due: card.due ? { ...card.due } : null,
  repeat: card.repeat !== null,
  priority: card.priority,
  doing: card.doing,
  done: card.done,
  blocked: card.blocked,
  waits: card.blockers.filter((one) => !one.done).map((one) => one.number),
  run: card.run?.state ?? null,
})

/** Доска проекта IDE: проекты трекера, потоки, колонки и карточки сверху вниз, как в окне. */
export const boardWire = (board: TrackerBoard, clock: ClockFormatWire): TrackerBoardWire => ({
  clock,
  projects: board.projects.map((project) => ({
    id: project.id,
    title: project.title,
    flows: project.flows.map((flow) => ({
      id: flow.id,
      title: flow.title,
      subtitle: flow.subtitle,
      groups: flow.groups.map((group) => ({
        id: group.id,
        title: group.title,
        subtitle: group.subtitle,
        day: group.day,
        cards: group.tasks.map(cardSummary),
        hiddenDone: 0,
      })),
    })),
  })),
})

const withoutDone = (flow: TrackerFlowWire): TrackerFlowWire => ({
  ...flow,
  groups: flow.groups.map((group) => ({
    ...group,
    cards: group.cards.filter((card) => !card.done),
    hiddenDone: group.hiddenDone + group.cards.filter((card) => card.done).length,
  })),
})

const hasDay = (flow: TrackerFlowWire, today: string) =>
  flow.groups.some((group) => group.day === today)

/**
 * Доска в кадр: целиком, иначе без сделанных карточек - сначала в потоках без сегодняшней колонки
 * (прошлые и будущие недели), потом в остальных; у колонки остаётся их число (hiddenDone).
 * Открытые важнее: их не убирает никто, длинные строки режет последний шаг.
 */
export const fitBoard = (
  wire: TrackerBoardWire,
  today: string,
  budget: number = READ_BUDGET,
  redact: Redact = asIs,
): TrackerBoardWire | null => {
  let board = redactStrings(wire, redact) as TrackerBoardWire

  if (sizeOf(board) <= budget) return board

  const order = board.projects
    .flatMap((project) => project.flows)
    .sort((a, b) => Number(hasDay(a, today)) - Number(hasDay(b, today)))

  for (const target of order) {
    board = {
      ...board,
      projects: board.projects.map((project) => ({
        ...project,
        flows: project.flows.map((flow) => (flow.id === target.id ? withoutDone(flow) : flow)),
      })),
    }

    if (sizeOf(board) <= budget) return board
  }

  return fitValue(board, budget)
}

/** Карточка на доске и где она лежит; нет - null. */
export const findCard = (
  board: TrackerBoard,
  cardId: string,
): { card: TrackerCard; place: TrackerPlaceWire } | null => {
  for (const project of board.projects) {
    for (const flow of project.flows) {
      for (const group of flow.groups) {
        const card = group.tasks.find((one) => one.id === cardId)

        if (card) {
          return { card, place: { project: project.title, flow: flow.title, group: group.title } }
        }
      }
    }
  }

  return null
}

const refWire = (ref: TrackerCardRef): TrackerRefWire => ({
  id: ref.id,
  number: ref.number,
  title: ref.title,
  done: ref.done,
})

/**
 * Карточка целиком. scenario - имя сценария карточки: null - сценарий не нашёлся на полках
 * (удалили), undefined - у карточки сценария нет.
 */
export const cardWire = (
  card: TrackerCard,
  place: TrackerPlaceWire,
  scenario: string | null | undefined,
  clock: ClockFormatWire,
): TrackerCardWire => ({
  ...cardSummary(card),
  place,
  description: card.description,
  rule: card.repeat
    ? {
        every: card.repeat.every,
        unit: card.repeat.unit,
        weekdays: [...card.repeat.weekdays],
        fromDone: card.repeat.fromDone,
      }
    : null,
  doneAt: card.doneAt,
  blockers: card.blockers.map(refWire),
  unblocks: card.unblocks.map(refWire),
  scenario: scenario === undefined ? null : { name: scenario },
  clock,
})

/** Доска проекта IDE для списка задач: чей проект (ключ) и сама доска. */
export type KeyedBoard = { projectKey: string; board: TrackerBoard }

/**
 * Порядок по сроку: без срока - после любого, день без времени - раньше того же дня со временем
 * (ключ дня - начало ключа дня со временем). Строки сравниваются кодами, а не по языку: так
 * «YYYY-MM-DD HH:MM» идёт по времени.
 */
const byDue = (a: TrackerTaskWire, b: TrackerTaskWire): number => {
  if (!a.due || !b.due) return Number(!a.due) - Number(!b.due)

  const one = `${a.due.date} ${a.due.time ?? ''}`
  const two = `${b.due.date} ${b.due.time ?? ''}`

  return one < two ? -1 : one > two ? 1 : 0
}

/**
 * Открытые задачи всех досок: в работе - первыми, дальше по сроку, без срока - в конце; равные
 * - по порядку досок. Два пути одного пространства (клон, worktree) дают одни карточки - они
 * идут один раз, с первым проектом.
 */
export const openTasks = (boards: readonly KeyedBoard[]): TrackerTaskWire[] => {
  const seen = new Set<string>()
  const tasks: TrackerTaskWire[] = []

  for (const { projectKey, board } of boards) {
    for (const project of board.projects) {
      for (const flow of project.flows) {
        for (const group of flow.groups) {
          for (const card of group.tasks) {
            if (card.done || seen.has(card.id)) continue

            seen.add(card.id)
            tasks.push({
              ...cardSummary(card),
              projectKey,
              place: { project: project.title, flow: flow.title, group: group.title },
            })
          }
        }
      }
    }
  }

  return tasks
    .map((task, index) => ({ task, index }))
    .sort(
      (a, b) =>
        Number(b.task.doing) - Number(a.task.doing) || byDue(a.task, b.task) || a.index - b.index,
    )
    .map(({ task }) => task)
}

/** Задачи в кадр: сколько влезает с начала порядка (поздние и без срока отпадают), cut - если не все. */
export const fitTasks = (
  tasks: readonly TrackerTaskWire[],
  clock: ClockFormatWire,
  budget: number = READ_BUDGET,
  redact: Redact = asIs,
): TrackerTasksWire => {
  const clean = redactStrings(tasks, redact) as TrackerTaskWire[]
  const whole: TrackerTasksWire = { tasks: clean, cut: false, clock }

  if (sizeOf(whole) <= budget) return whole

  let used = sizeOf({ tasks: [], cut: true, clock })
  const kept: TrackerTaskWire[] = []

  for (const task of clean) {
    const fitted = fitValue(task, budget - used)
    const size = fitted ? sizeOf(fitted) + 1 : Number.POSITIVE_INFINITY

    if (!fitted || used + size > budget) break

    kept.push(fitted)
    used += size
  }

  return { tasks: kept, cut: true, clock }
}
