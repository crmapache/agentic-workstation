import { COUNT_MAX } from './IconButton.constants'

/**
 * Что пишет капля счётчика (ADR 0217): ничего при нуле и меньше, «9+» больше COUNT_MAX. Дробь и
 * не число до капли не доходят: счётчик считает то, что ждёт человека, штуками.
 */
export const countText = (count: number | undefined): string | null => {
  if (count === undefined || !Number.isFinite(count) || count < 1) return null

  return count > COUNT_MAX ? `${COUNT_MAX}+` : String(Math.floor(count))
}
