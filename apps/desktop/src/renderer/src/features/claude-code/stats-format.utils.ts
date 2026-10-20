import { MONTHS } from './stats.constants'

/**
 * Как статистика пишет цифры: длительности в часах и минутах, тысячи через пробел,
 * большие числа короче, даты как в календаре. Одно место на всю вкладку: «38h 10m» и
 * «38 h 10 min» про одну цифру читались бы как две разные.
 */

const trimZero = (text: string) => text.replace(/\.0$/, '')

/** «1 284» - тысячи через обычный пробел: число с ним вставляется в поиск цифрами. */
export const groupThousands = (value: number): string => {
  const rounded = Math.round(value)
  const digits = String(Math.abs(rounded))
  const groups: string[] = []

  for (let end = digits.length; end > 0; end -= 3)
    groups.unshift(digits.slice(Math.max(0, end - 3), end))

  return (rounded < 0 ? '-' : '') + groups.join(' ')
}

/** «18.4k», «41.2M»; меньше десяти тысяч - целиком. */
export const compactNumber = (value: number): string => {
  const abs = Math.abs(value)

  if (abs >= 1_000_000) return `${trimZero((value / 1_000_000).toFixed(1))}M`
  if (abs >= 10_000) return `${trimZero((value / 1_000).toFixed(1))}k`

  return groupThousands(value)
}

/** «2 794M» - токены в миллионах, как «tok» у поля ввода; меньше миллиона - «18.4k». */
export const tokenMillions = (value: number): string =>
  Math.abs(value) >= 1_000_000 ? `${groupThousands(value / 1_000_000)}M` : compactNumber(value)

/** «500M», «1.5B» - токены на шкале графика, где места на четыре знака. */
export const tokenScale = (value: number): string => {
  const abs = Math.abs(value)

  if (abs >= 1_000_000_000) return `${trimZero((value / 1_000_000_000).toFixed(1))}B`
  if (abs >= 1_000_000)
    return `${trimZero((value / 1_000_000).toFixed(abs >= 100_000_000 ? 0 : 1))}M`
  if (abs >= 1_000) return `${Math.round(value / 1_000)}k`

  return String(Math.round(value))
}

/** «38h 10m», «45m», «0m». */
export const duration = (minutes: number): string => {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const rest = whole % 60

  return hours === 0 ? `${rest}m` : `${hours}h ${String(rest).padStart(2, '0')}m`
}

/**
 * Тесная запись рядом с целью: «45m», «2.9h». Десятые часа, а не минуты: «4h13/8h» -
 * четыре цифры подряд с двумя смыслами между ними.
 */
export const durationTight = (minutes: number): string => {
  const whole = Math.max(0, Math.round(minutes))

  return whole < 60 ? `${whole}m` : `${trimZero((whole / 60).toFixed(1))}h`
}

/** «+6h», «-45m», «±0m» - против прошлого отрезка той же длины. */
export const durationDelta = (minutes: number): string => {
  const rounded = Math.round(minutes)

  if (rounded === 0) return '±0m'

  const sign = rounded > 0 ? '+' : '-'
  const abs = Math.abs(rounded)
  const hours = Math.floor(abs / 60)
  const rest = abs % 60

  if (hours === 0) return `${sign}${rest}m`

  return rest === 0 ? `${sign}${hours}h` : `${sign}${hours}h ${rest}m`
}

/** «41s», «14m 02s», «1h 03m» - длина хода из миллисекунд. */
export const turnLength = (millis: number): string => {
  const seconds = Math.max(0, Math.round(millis / 1000))

  if (seconds < 60) return `${seconds}s`

  const minutes = Math.floor(seconds / 60)

  if (minutes < 60) return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`

  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
}

/** «$974», «$0.42» - цена по прайсу API того, что уже оплачено подпиской. */
export const money = (usd: number): string => {
  if (usd >= 100) return `$${groupThousands(usd)}`
  if (usd >= 10) return `$${usd.toFixed(1)}`

  return `$${usd.toFixed(2)}`
}

/** «Aug 14» из «2026-08-14». */
export const shortDate = (date: string): string =>
  `${MONTHS[Number(date.slice(5, 7)) - 1] ?? ''} ${Number(date.slice(8, 10))}`

/** «Aug 14, 2026» - когда год важен. */
export const longDate = (date: string): string => `${shortDate(date)}, ${date.slice(0, 4)}`

/** «10:00» из часа дня. */
export const clock = (hour: number): string =>
  `${String(((hour % 24) + 24) % 24).padStart(2, '0')}:00`
