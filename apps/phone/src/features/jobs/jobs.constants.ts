import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

/**
 * Тона прогона задания - как у прогона сценария: работает - жёлтый, ждёт человека - оранжевый,
 * спит - серый, сделано - зелёный, сбой - красный.
 */
export const JOB_RUN_TONES: Record<string, BadgeTone> = {
  running: 'warning',
  waiting: 'accent',
  sleeping: 'neutral',
  done: 'success',
  failed: 'danger',
  stopped: 'neutral',
  skipped: 'neutral',
}

/** Прогон ещё не кончился: идёт, ждёт человека или поручение спит до события. */
export const OPEN_RUN_STATES: ReadonlySet<string> = new Set(['running', 'waiting', 'sleeping'])

/**
 * Сбои, после которых прогон продолжают с места (Continue), - те же, что дают кнопку resume у
 * уведомления о сбое в IDE (failureActions): оборвала закрытая IDE, процесс упал, ход кончился
 * ошибкой, слишком долго, пределы поручения.
 */
export const RESUMABLE_FAILURES: ReadonlySet<string> = new Set([
  'ideClosed',
  'crashed',
  'turnError',
  'tooLong',
  'overBudget',
  'wakeLimit',
  'expired',
])

/** Шаг interval: до часа - минутами, дальше - часами. */
export const MINUTES_IN_HOUR = 60

/** День месяца «последний» у monthly: 31-е в феврале - это 28-е или 29-е. */
export const LAST_MONTH_DAY = 31
