import { parseDay } from '@shared/task-clock'
import type {
  TrackerDue,
  TrackerCard,
  TrackerGroup,
  TrackerRepeat,
  TrackerCardRun,
  TrackerProject,
  TrackerPriority,
  TrackerRepeatUnit,
} from '@shared/tracker'
import { isInQueue } from '@shared/tracker'
import { dayNumber, weekdayOf } from '@shared/tracker-repeat'

import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

import type { NearDayWords } from '../../lib/dates.utils'
import {
  daysBetween,
  nearDayLabel,
  ordinalLabel,
  weekdayNames,
  monthDayLabel,
} from '../../lib/dates.utils'
import { WORK_WEEK } from './tracker.constants'
import type { TrackerNode, RepeatPreset } from './tracker.types'

/** Местная полночь дня срока; null - не дата (главный процесс такой срок не пропускает). */
export const dueDayOf = (due: TrackerDue): number | null => parseDay(due.date)?.getTime() ?? null

/**
 * Тон срока: прошёл - красный, сегодня - оранжевый, дальше - спокойный. Сделанное и срок, который
 * не читается датой, - спокойно: торопить нечем.
 */
export const dueTone = (due: TrackerDue, today: number, done: boolean): BadgeTone => {
  const day = dueDayOf(due)

  if (done || day === null) return 'neutral'

  const days = daysBetween(today, day)

  return days < 0 ? 'danger' : days === 0 ? 'accent' : 'neutral'
}

/** Тон приоритета как в Todoist: P1 - красный, P2 - жёлтый, P3 - мятный, P4 - не показывается. */
export const priorityTone = (priority: TrackerPriority): BadgeTone | null =>
  priority === 1 ? 'danger' : priority === 2 ? 'warning' : priority === 3 ? 'info' : null

/** Тон метки прогона карточки; gone - метки нет. */
export const runTone = (run: TrackerCardRun): BadgeTone | null =>
  run.state === 'running'
    ? 'accent'
    : run.state === 'done'
      ? 'success'
      : run.state === 'failed'
        ? 'danger'
        : run.state === 'stopped' || run.state === 'refused'
          ? 'warning'
          : run.state === 'waiting'
            ? 'neutral'
            : null

/**
 * Открытые карточки группы, которые могут пойти в очередь, - тем же правилом, что у главного
 * процесса: не сделанные и не стоящие в очереди, по порядку доски. Карточка без сценария идёт
 * пометкой - очередь пройдёт мимо; в очередь queueId, где она уже стояла пометкой, второй раз не
 * идёт. Кто из них уйдёт и в каком порядке, решает queuePlan (ADR 0230).
 */
export const queueCardsOf = (group: TrackerGroup, queueId: string | null = null): TrackerCard[] =>
  group.tasks.filter(
    (card) =>
      !card.done &&
      !isInQueue(card.run) &&
      !(!card.scenario && queueId !== null && card.run?.queueId === queueId),
  )

/** Соседи для перетаскивания: кто следующий в группе, в потоке, на доске. */
export type BoardNeighbours = {
  nextTask: Map<string, string | null>
  nextGroup: Map<string, string | null>
  nextFlow: Map<string, string | null>
  /** Группа задачи и поток группы: «то же место» - только в своём же списке. */
  groupOf: Map<string, string>
  flowOf: Map<string, string>
}

const nextOf = (ids: readonly string[]) =>
  new Map(ids.map((id, index) => [id, ids[index + 1] ?? null]))

export const neighboursOf = (project: TrackerProject): BoardNeighbours => {
  const neighbours: BoardNeighbours = {
    nextTask: new Map(),
    nextGroup: new Map(),
    nextFlow: nextOf(project.flows.map((flow) => flow.id)),
    groupOf: new Map(),
    flowOf: new Map(),
  }

  for (const flow of project.flows) {
    for (const [id, next] of nextOf(flow.groups.map((group) => group.id)))
      neighbours.nextGroup.set(id, next)

    for (const group of flow.groups) {
      neighbours.flowOf.set(group.id, flow.id)

      for (const [id, next] of nextOf(group.tasks.map((task) => task.id)))
        neighbours.nextTask.set(id, next)

      for (const task of group.tasks) neighbours.groupOf.set(task.id, group.id)
    }
  }

  return neighbours
}

/**
 * Срок словами: «Today 09:30», «Tomorrow», «Fri», дальше - «Tue, Dec 1». Срок, который не
 * читается датой, - как записан.
 */
export const dueLabel = (due: TrackerDue, today: number, words: NearDayWords): string => {
  const day = dueDayOf(due)
  const date = day === null ? due.date : nearDayLabel(day, today, words)

  return due.time ? `${date} ${due.time}` : date
}

/** День недели начала правила (1 - понедельник … 7 - воскресенье); null - начало не дата. */
export const startWeekday = (start: string): number | null => {
  const day = dayNumber(start)

  return day === null ? null : weekdayOf(day)
}

/**
 * Повтор словами: ключ i18n под `tracker.repeat` и значения - всегда все (пустые, где подписи они
 * не нужны): у разных подписей одни и те же подстановки.
 */
export type RepeatWords = {
  key: RepeatPreset | `after.${TrackerRepeatUnit}`
  values: { count: number; days: string; day: string; date: string }
}

/**
 * Повтор словами для окна и плитки: «Every weekday», «Every 2 weeks on Mon, Thu», «Every month on
 * the 31st», «3 days after completion». Число месяца и день года берутся от начала правила.
 */
export const repeatWords = (repeat: TrackerRepeat): RepeatWords => {
  const start = parseDay(repeat.start)?.getTime() ?? null
  const { unit, weekdays } = repeat
  const names = weekdayNames()
  const first = startWeekday(repeat.start)
  const days = weekdays.length > 0 ? weekdays : first === null ? [] : [first]
  const values = {
    count: repeat.every,
    days: days.map((day) => names[day - 1] ?? '').join(', '),
    day: start === null ? '' : ordinalLabel(new Date(start).getDate()),
    date: start === null ? '' : monthDayLabel(start),
  }
  const once = repeat.every === 1

  if (repeat.fromDone) return { key: `after.${unit}`, values }
  if (unit === 'week' && once && weekdays.length === 7) return { key: 'daily', values }
  if (unit === 'week' && once && weekdays.join() === WORK_WEEK.join())
    return { key: 'weekdays', values }

  return {
    key:
      unit === 'day'
        ? 'daily'
        : unit === 'week'
          ? 'weekly'
          : unit === 'month'
            ? 'monthly'
            : 'yearly',
    values,
  }
}

/**
 * Один обход доски проект → поток → группа → карточка для поиска по id: окна,
 * отправка и призрак перетаскивания берут узел отсюда, а не обходят доску каждый по-своему.
 */
export const findNode = (projects: readonly TrackerProject[], id: string): TrackerNode | null => {
  for (const project of projects) {
    if (project.id === id) return { kind: 'project', project }

    for (const flow of project.flows) {
      if (flow.id === id) return { kind: 'flow', flow, project }

      for (const group of flow.groups) {
        if (group.id === id) return { kind: 'group', group, flow, project }

        const card = group.tasks.find((one) => one.id === id)

        if (card) return { kind: 'card', card, group, flow, project }
      }
    }
  }

  return null
}
