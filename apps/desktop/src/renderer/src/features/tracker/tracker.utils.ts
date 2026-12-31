import { parseDay } from '@shared/task-clock'
import type {
  TrackerDue,
  TrackerCard,
  TrackerList,
  TrackerGroup,
  TrackerRepeat,
  TrackerCardRun,
  TrackerPriority,
  TrackerRepeatUnit,
} from '@shared/tracker'
import { isInQueue } from '@shared/tracker'
import { shiftDate, dayGroupOf } from '@shared/tracker-days'
import { dateOfDay, dayNumber, weekdayOf, todayNumber } from '@shared/tracker-repeat'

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

/**
 * Что от дня карточки (или подзадачи) показать в дне недельного листа: сам день говорит шапка.
 * whole - словами: просрочен («Yesterday» красным) или повторяется; time - только время; null -
 * ничего.
 */
export const dueInDay = (
  card: Pick<TrackerCard, 'day' | 'done' | 'repeat'>,
  today: number,
): 'whole' | 'time' | null => {
  const { day: due } = card

  if (!due) return null
  if (dueTone(due, today, card.done) === 'danger' || (card.repeat && !due.time)) return 'whole'

  return due.time ? 'time' : null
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

/** Соседи для перетаскивания: кто следующий в группе и среди колонок листа. */
export type BoardNeighbours = {
  nextTask: Map<string, string | null>
  nextGroup: Map<string, string | null>
  /** Группа карточки: «то же место» - только в своей же группе. */
  groupOf: Map<string, string>
  groups: Map<string, TrackerGroup>
}

const nextOf = (ids: readonly string[]) =>
  new Map(ids.map((id, index) => [id, ids[index + 1] ?? null]))

export const neighboursOf = (list: TrackerList): BoardNeighbours => {
  const neighbours: BoardNeighbours = {
    nextTask: new Map(),
    nextGroup: nextOf(list.groups.map((group) => group.id)),
    groupOf: new Map(),
    groups: new Map(list.groups.map((group) => [group.id, group])),
  }

  for (const group of list.groups) {
    for (const [id, next] of nextOf(group.tasks.map((task) => task.id)))
      neighbours.nextTask.set(id, next)

    for (const task of group.tasks) neighbours.groupOf.set(task.id, group.id)
  }

  return neighbours
}

/** Дни старше этого из памяти свёрнутого уходят: их недели уже в прошлом списком. */
const KEEP_FOLDS_DAYS = 60

/** Свёрнутое без давних дней: иначе запись росла бы на семь дней каждую неделю, пока жива IDE. */
export const keptFolds = (
  folded: Readonly<Record<string, boolean>>,
  now: number,
): Record<string, boolean> => {
  const oldest = shiftDate(dateOfDay(todayNumber(now)), -KEEP_FOLDS_DAYS)

  return Object.fromEntries(
    Object.entries(folded).filter(([id]) => {
      const date = dayGroupOf(id)?.date

      return !date || date >= oldest
    }),
  )
}

/** Сколько карточек с раскрытыми подзадачами помнить: давно раскрытые уходят первыми. */
const KEEP_SPREAD = 100

/** Раскрытые карточки после нажатия: раскрытая сейчас - последней. */
export const keptSpread = (
  spread: Readonly<Record<string, true>>,
  cardId: string,
  isSpread: boolean,
): Record<string, true> => {
  const others = Object.keys(spread).filter((id) => id !== cardId)
  const ids = isSpread ? [...others, cardId].slice(-KEEP_SPREAD) : others

  return Object.fromEntries(ids.map((id) => [id, true as const]))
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
 * Один обход доски лист → группа → карточка для поиска по id: окна, отправка и призрак
 * перетаскивания берут узел отсюда, а не обходят доску каждый по-своему.
 */
export const findNode = (lists: readonly TrackerList[], id: string): TrackerNode | null => {
  for (const list of lists) {
    if (list.id === id) return { kind: 'list', list }

    for (const group of list.groups) {
      if (group.id === id) return { kind: 'group', group, list }

      const card = group.tasks.find((one) => one.id === id)

      if (card) return { kind: 'card', card, group, list }
    }
  }

  return null
}

/**
 * Группа листа, где лежит то, что просят показать: группа карточки или сама группа. День без карточек
 * доска не присылает, и узнаётся он по своему id. null - это не с этого листа или лист целиком.
 */
export const revealedGroup = (list: TrackerList, id: string): string | null => {
  const node = findNode([list], id)

  if (node?.kind === 'card' || node?.kind === 'group') return node.group.id

  return dayGroupOf(id)?.listId === list.id ? id : null
}
