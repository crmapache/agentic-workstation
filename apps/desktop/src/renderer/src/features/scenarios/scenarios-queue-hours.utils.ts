import type { ClockFormat } from '@shared/clock'
import { isAlwaysOn, nextClosing, nextOpening, isWorkingTime } from '@shared/queue-hours'
import type { QueueHours, ScenarioQueue } from '@shared/scenario-queues'

import { clockRangeLabel } from '../../lib/dates.utils'
import { waitingItems, runningItemOf } from './scenarios-queues.utils'

/**
 * Рабочие часы очереди на экране (ADR 0074): дни и окно словами, что часы сделают прямо сейчас
 * и почему очередь стоит вне них. Арифметика окна - общая с главным процессом
 * (`shared/queue-hours.ts`): окно говорит то же, что потом сделает очередь.
 */

/** Часы, с которыми открывается окно у очереди без них: будни, с 10 до 19. */
export const DEFAULT_HOURS: QueueHours = { from: 10 * 60, to: 19 * 60, days: [1, 2, 3, 4, 5] }

/** Окно словами («10:00 AM - 7:00 PM»); null - сутки целиком (начало и конец совпали). */
export const spanLabel = (hours: QueueHours, format: ClockFormat): string | null =>
  hours.from === hours.to ? null : clockRangeLabel(hours.from, hours.to, format)

/** Что часы сделают, если сохранить их сейчас. */
export type HoursNow =
  | { kind: 'noDays' }
  /** Окно идёт: очередь работает и уснёт в until. */
  | { kind: 'inside'; until: number }
  /** Окна нет: идущий прогон встанет сразу, очередь проснётся в until. */
  | { kind: 'outside'; until: number }
  /** Все дни по суткам: очередь не спит никогда. */
  | { kind: 'always' }

export const hoursNow = (hours: QueueHours, now: number): HoursNow => {
  if (hours.days.length === 0) return { kind: 'noDays' }
  if (isAlwaysOn(hours)) return { kind: 'always' }

  return isWorkingTime(hours, now)
    ? { kind: 'inside', until: nextClosing(hours, now) }
    : { kind: 'outside', until: nextOpening(hours, now) }
}

/** Почему спящая очередь стоит - строкой на её полосе. */
export type QueueRest =
  /**
   * Сценарий на паузе от часов: проснувшись, очередь снимет её сама, а оборванный ночью выходом
   * IDE - продолжит с места.
   */
  | { kind: 'paused'; name: string; until: number }
  /** Ждущий не стартует до утра; идущий (если есть) человек взял на себя. */
  | { kind: 'waiting'; until: number }

/** null - очередь не спит или спать ей не над чем: ничего не идёт и не ждёт. */
export const queueRest = (queue: ScenarioQueue): QueueRest | null => {
  const { nap } = queue
  const running = runningItemOf(queue)
  const napping = nap?.runId ? queue.items.find((item) => item.runId === nap.runId) : undefined

  if (!nap || queue.closedAt > 0) return null
  if (napping && (napping.state === 'running' || napping.state === 'stopped')) {
    return { kind: 'paused', name: napping.scenarioName, until: nap.until }
  }

  return running || waitingItems(queue).length > 0 ? { kind: 'waiting', until: nap.until } : null
}
