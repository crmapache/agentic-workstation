/**
 * Окно контекста - сколько токенов набирает разговор, прежде чем Claude Code его сожмёт (ADR
 * 0267). Одно правило на обе стороны: окно говорит человеку, что не так с числом, главный процесс
 * такое же число не принимает.
 */

/** Меньше CLI не берёт: `--autocompact 99999` - отказ, и процесс не поднялся бы вовсе. */
export const CONTEXT_WINDOW_MIN = 100_000

/**
 * Больше окна моделей Claude не бывает. CLI принял бы и два миллиона, но молча прижал бы их к окну
 * модели: настройка показывала бы не то, что действует.
 */
export const CONTEXT_WINDOW_MAX = 1_000_000

/** Почему число не годится окном. */
export type ContextWindowProblem = 'notNumber' | 'tooSmall' | 'tooBig'

/** Что не так с числом токенов; null - годится. */
export const contextWindowProblem = (tokens: number): ContextWindowProblem | null => {
  if (!Number.isInteger(tokens)) return 'notNumber'
  if (tokens < CONTEXT_WINDOW_MIN) return 'tooSmall'

  return tokens > CONTEXT_WINDOW_MAX ? 'tooBig' : null
}
