import type {
  TrackerCard,
  TrackerList,
  TrackerBoard,
  TrackerGroup,
  TrackerCardRef,
} from '@shared/tracker'
import {
  dayTitle,
  mondayOf,
  shiftDate,
  weekDates,
  weekTitle,
  dayGroupId,
  weeksBetween,
} from '@shared/tracker-days'
import { openSubtasks, subtasksHold, subtaskProgress } from '@shared/tracker-subtasks'

import type {
  TrackerDueWire,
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
import {
  compareDue,
  hasOpenWork,
  attentionDue,
} from '@agentic-workstation/remote-protocol/tracker-attention'

import type { Redact } from './fit'
import { asIs, sizeOf, fitValue, redactStrings } from './fit'
import { READ_BUDGET } from './reads-fit'

/**
 * Доска, карточка и задачи трекера телефону (ADR 0232). Только то, что видно на доске окна: поля
 * сценария карточки (ответы на его вопросы) и отметка запуска в срок остаются в IDE.
 */

const stepsWire = (card: TrackerCard) => {
  const { done, count } = subtaskProgress(card.subtasks)

  return { done, total: count }
}

/**
 * Карточка строкой списка: номер, заголовок, метки; кого ждёт - номерами несделанных, а
 * обстоятельства, которые ещё не случились (ADR 0274), и чего ждут подзадачи, если держат карточку
 * они (ADR 0296), - словами; подзадачи - счётом, открытые пункты лога - числом и ближайшим сроком
 * (ADR 0237).
 */
export const cardSummary = (card: TrackerCard): TrackerCardSummaryWire => ({
  id: card.id,
  number: card.number,
  title: card.title,
  subtitle: card.subtitle,
  due: card.due ? { ...card.due } : null,
  day: card.day ? { ...card.day } : null,
  repeat: card.repeat !== null,
  priority: card.priority,
  doing: card.doing,
  done: card.done,
  blocked: card.blocked,
  waits: card.blockers.filter((one) => !one.done).map((one) => one.number),
  obstacles: [
    ...card.obstacles.filter((one) => !one.done).map((one) => one.text),
    ...(subtasksHold(card.subtasks) ? openSubtasks(card.subtasks).map((one) => one.waits) : []),
  ],
  ...(card.subtasks.length > 0 && { steps: stepsWire(card) }),
  run: card.run?.state ?? null,
  checks: { open: card.checks.open, next: card.checks.next ? { ...card.checks.next } : null },
})

const groupWire = (group: TrackerGroup) => ({
  id: group.id,
  title: group.title,
  subtitle: group.subtitle,
  day: group.day,
  cards: group.tasks.map(cardSummary),
  hiddenDone: 0,
})

/** Недель вперёд, даже пустых: на них ставят новую карточку; назад - только где что-то есть. */
const WEEKS_AHEAD = 3
const WEEKS_BACK = 4

/** Какие недели едут телефону: последние прошлые, прошлые с несделанным, эта и следующие. */
const shownWeeks = (list: TrackerList, today: string): string[] => {
  const current = mondayOf(today)
  const busy = new Map<string, boolean>()

  for (const { day, tasks } of list.groups) {
    if (day === null) continue

    const monday = mondayOf(day)

    busy.set(monday, busy.get(monday) === true || tasks.some((card) => !card.done))
  }

  const ahead = Array.from({ length: WEEKS_AHEAD + 1 }, (_, index) => shiftDate(current, 7 * index))
  const past = [...busy].filter(
    ([monday, open]) =>
      monday > ahead[WEEKS_AHEAD]! ||
      (monday < current && (open || weeksBetween(monday, current) <= WEEKS_BACK)),
  )

  return [...new Set([...past.map(([monday]) => monday), ...ahead])].sort()
}

/**
 * Лист телефону - прежним видом «потоки с колонками» (ADR 0232, 0289): телефон и IDE обновляются
 * врозь, а вид тот же, что у недель до листов. Неделя - поток из семи дней с датами, карточки без
 * срока - своим потоком; канбан - один поток без названия.
 */
const flowsOf = (list: TrackerList, today: string): TrackerFlowWire[] => {
  if (list.template === 'board')
    return [{ id: list.id, title: '', subtitle: '', groups: list.groups.map(groupWire) }]

  const days = new Map(list.groups.map((group) => [group.day, group]))
  const undated = days.get(null)
  const weeks = shownWeeks(list, today).map((monday) => ({
    id: `${list.id}_w${monday}`,
    title: weekTitle(monday),
    subtitle: '',
    groups: weekDates(monday).map((date) =>
      groupWire(
        days.get(date) ?? {
          id: dayGroupId(list.id, date),
          title: dayTitle(date),
          subtitle: '',
          isDay: true,
          day: date,
          done: false,
          tasks: [],
        },
      ),
    ),
  }))

  return undated
    ? [
        ...weeks,
        { id: undated.id, title: undated.title, subtitle: '', groups: [groupWire(undated)] },
      ]
    : weeks
}

/** Доска проекта IDE: листы, недели или колонки и карточки сверху вниз; today - день машины. */
export const boardWire = (
  board: TrackerBoard,
  clock: ClockFormatWire,
  today: string,
): TrackerBoardWire => ({
  clock,
  projects: board.lists.map((list) => ({
    id: list.id,
    title: list.title,
    flows: flowsOf(list, today),
  })),
})

/** Где карточка лежит, словами: лист, неделя (у канбана - пусто) и колонка или день. */
const placeOf = (list: TrackerList, group: TrackerGroup): TrackerPlaceWire => ({
  project: list.title,
  flow: group.day === null ? '' : weekTitle(mondayOf(group.day)),
  group: group.title,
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
): { card: TrackerCard; place: TrackerPlaceWire; groupId: string } | null => {
  for (const list of board.lists) {
    for (const group of list.groups) {
      const card = group.tasks.find((one) => one.id === cardId)

      if (card) return { card, place: placeOf(list, group), groupId: group.id }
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
  subtasks: card.subtasks.map((one) => ({ ...one, due: one.due ? { ...one.due } : null })),
  allObstacles: card.obstacles.map(({ text, done }) => ({ text, done })),
  scenario: scenario === undefined ? null : { name: scenario },
  clock,
  lock: card.lock,
})

/** Доска проекта IDE для списка задач: чей проект (ключ) и сама доска. */
export type KeyedBoard = { projectKey: string; board: TrackerBoard }

/** Срок без времени: сравнить только дни. */
const dayOnly = (due: TrackerDueWire | null): TrackerDueWire | null => due && { ...due, time: null }

/**
 * Открытая работа всех досок: несделанные карточки и сделанные с открытыми пунктами лога (ADR
 * 0237). В работе - первыми, дальше по дню внимания (свой срок или ближайший пункт, что раньше), без
 * него - в конце; внутри дня доступные выше заблокированных, как на доске (ADR 0300), потом по
 * времени; равные - по порядку досок. Два пути одного пространства (клон, worktree)
 * дают одни карточки - они идут один раз, с первым проектом.
 */
export const openTasks = (boards: readonly KeyedBoard[]): TrackerTaskWire[] => {
  const seen = new Set<string>()
  const tasks: TrackerTaskWire[] = []

  for (const { projectKey, board } of boards) {
    for (const list of board.lists) {
      for (const group of list.groups) {
        for (const card of group.tasks) {
          const summary = cardSummary(card)

          if (!hasOpenWork(summary) || seen.has(card.id)) continue

          seen.add(card.id)
          tasks.push({ ...summary, projectKey, place: placeOf(list, group) })
        }
      }
    }
  }

  return tasks
    .map((task, index) => ({ task, index }))
    .sort(
      (a, b) =>
        Number(b.task.doing) - Number(a.task.doing) ||
        compareDue(dayOnly(attentionDue(a.task)), dayOnly(attentionDue(b.task))) ||
        Number(a.task.blocked) - Number(b.task.blocked) ||
        compareDue(attentionDue(a.task), attentionDue(b.task)) ||
        a.index - b.index,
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
