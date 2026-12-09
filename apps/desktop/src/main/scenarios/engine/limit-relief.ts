/**
 * Когда прогону, которому отказал лимит, пробовать снова. Аккаунт он сам не меняет (ADR 0174):
 * ждёт сброса на аккаунте, выбранном в панели, или того, что человек выберет другой.
 */

/** Сброс не назван - смотреть снова через четверть часа. */
export const UNKNOWN_RESET_MS = 15 * 60 * 1000

/** Не чаще раза в минуту: сброс по часам сервера, ранний запрос получит отказ. */
export const MIN_WAIT_MS = 60 * 1000

/** Запас к сбросу: часы сервера и наши расходятся. */
export const RESET_SLACK_MS = 30_000

export const retryAt = (until: number | null, now: number): number =>
  Math.max(until ?? now + UNKNOWN_RESET_MS, now + MIN_WAIT_MS)
