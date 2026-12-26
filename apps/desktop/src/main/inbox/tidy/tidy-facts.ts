import type { CalendarSourceView } from '@shared/calendar'
import type { InboxItem } from '@shared/inbox'
import { localMoment } from '@shared/local-time'
import type { Task, TaskSchedule, TaskRunSummary } from '@shared/tasks'
import { DAY_MS, HOUR_MS, MINUTE_MS } from '@shared/time-units'
import type { TrackerCardRef } from '@shared/tracker'
import { cardIdOf } from '@shared/tracker-link'
import { numberedTitle } from '@shared/tracker-text'

import { cardsOf } from '../inbox-view'

/**
 * Что IDE сама знает о том, жив ли ещё повод уведомления (ADR 0290): прошло ли задание после сбоя,
 * когда пойдёт снова, сделана ли карточка, прочитан ли с тех пор календарь. Из текста уведомления
 * этого не узнать, а без этого «сбой» от вчера и «сбой», который уже починился, неотличимы.
 */

/** Откуда факты: задания и прогоны, карточки трекера, источники календаря. */
export type TidySources = {
  task: (taskId: string) => Task | undefined
  runs: () => readonly TaskRunSummary[]
  cards: (ids: readonly string[]) => TrackerCardRef[]
  calendars: () => readonly CalendarSourceView[]
}

/** Источник, которым подписаны карточки календаря IDE (calendar-notify, -morning, -reminders). */
const CALENDAR = 'Calendar'

const span = (ms: number): string => {
  const minutes = Math.round(ms / MINUTE_MS)

  if (minutes < 60) return `${minutes} min`
  if (ms < DAY_MS) return `${Math.round(ms / HOUR_MS)} h`

  const days = Math.floor(ms / DAY_MS)
  const hours = Math.round((ms - days * DAY_MS) / HOUR_MS)

  return hours > 0 ? `${days} d ${hours} h` : `${days} d`
}

/**
 * Момент с расстоянием до него: «Thursday 2026-12-25 17:26, 16 h ago». Разность дат модель считает
 * с ошибками, а человек ещё и ездит между поясами.
 */
export const momentWords = (at: number, now: number): string => {
  const gap = Math.abs(now - at)
  const distance = gap < MINUTE_MS ? 'right now' : at > now ? `in ${span(gap)}` : `${span(gap)} ago`

  return `${localMoment(at)}, ${distance}`
}

const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Как часто задание идёт само: от этого зависит, переделает ли оно пропущенное без человека. */
const rhythmWords = ({ repeat, every, days }: TaskSchedule): string => {
  const on = days.map((day) => WEEK[day - 1]).join(', ')

  switch (repeat) {
    case 'interval':
      return `every ${span(every * MINUTE_MS)}${on ? ` on ${on}` : ''}`
    case 'daily':
      return 'every day'
    case 'weekly':
      return on ? `weekly, on ${on}` : 'every day'
    case 'monthly':
      return 'once a month'
    case 'once':
      return 'once'
    case 'manual':
      return 'only by hand'
  }
}

const nextWords = (task: Task | undefined, now: number): string => {
  if (!task) return 'The task has been deleted since.'
  if (task.kind === 'goal') return ''
  if (!task.enabled) return 'The task is turned off now and will not run again by itself.'
  if (task.nextAt === 0) return 'The task will not run again by itself.'

  return `The task runs ${rhythmWords(task.schedule)}; its next run is ${momentWords(task.nextAt, now)}.`
}

const stateWords = (run: TaskRunSummary, now: number): string => {
  const ended = momentWords(run.endedAt || run.updatedAt, now)

  switch (run.state) {
    case 'running':
    case 'waiting':
      return 'is going on right now'
    case 'sleeping':
      return 'is asleep until an event'
    case 'done':
      return `finished fine (${ended})`
    case 'failed':
      return `failed again (${ended})`
    case 'stopped':
      return `was stopped (${ended})`
    case 'skipped':
      return `was skipped (${ended})`
  }
}

/** Судьба задания после уведомления: сам прогон продолжили, прошли новые, проверка снова тихая. */
const taskFacts = (item: InboxItem, sources: TidySources, now: number): string[] => {
  const { origin } = item

  if (origin.kind !== 'task') return []

  const runs = sources.runs().filter((run) => run.taskId === origin.taskId)
  const own = runs.find((run) => run.id === origin.runId)
  const since = item.arrivedAt
  const later = runs.filter((run) => run.id !== origin.runId && run.startedAt >= since)
  const real = later.filter((run) => run.state !== 'skipped')
  const last = real.reduce<TaskRunSummary | null>(
    (found, run) => (found && found.startedAt >= run.startedAt ? found : run),
    null,
  )
  // Пачка одинаковых «нового нет» - одна запись: конец её и есть последняя удачная проверка.
  const quietAt = Math.max(
    0,
    ...runs.filter((run) => run.skip === 'quiet').map((run) => run.endedAt || run.updatedAt),
  )
  const isResumed = item.kind === 'failure' && own && !own.failure

  return [
    isResumed ? `This very run was continued since and ${stateWords(own, now)}.` : '',
    last
      ? `Since this notification the task ran ${real.length === 1 ? 'once more' : `${real.length} more times`}; the last run ${stateWords(last, now)}.`
      : item.kind === 'failure' && !isResumed
        ? 'The task has not run again since.'
        : '',
    quietAt > since
      ? `Its check before a run worked later and found nothing new to do (${momentWords(quietAt, now)}).`
      : '',
    nextWords(sources.task(origin.taskId), now),
  ].filter(Boolean)
}

/** Карточки, к которым ведёт уведомление: дело сделано - напоминать о нём незачем. */
const cardFacts = (item: InboxItem, sources: TidySources): string[] =>
  sources
    .cards(cardsOf(item).map(cardIdOf))
    .map(
      (card) =>
        `The tracker card "${numberedTitle(card)}" it points to is ${card.done ? 'done' : 'still open'}.`,
    )

export const factsOf = (item: InboxItem, sources: TidySources, now: number): string[] => [
  ...taskFacts(item, sources, now),
  ...cardFacts(item, sources),
]

const syncWords = ({ name, sync }: CalendarSourceView, now: number): string => {
  const read = sync.lastOkAt
    ? `last read fine ${momentWords(sync.lastOkAt, now)}`
    : 'never read yet'
  const failed =
    sync.failure && sync.lastTriedAt
      ? `; the latest try failed (${momentWords(sync.lastTriedAt, now)})`
      : ''

  return `- ${name}: ${read}${failed}.`
}

/** Как сейчас читаются календари - если среди уведомлений есть карточки календаря. */
export const calendarFacts = (
  items: readonly InboxItem[],
  sources: TidySources,
  now: number,
): string =>
  items.some((item) => item.source === CALENDAR)
    ? sources
        .calendars()
        .map((source) => syncWords(source, now))
        .join('\n')
    : ''
