/** Часы суток в списке часа 24-часового поля. */
export const HOURS: readonly number[] = Array.from({ length: 24 }, (_, hour) => hour)

/** Часы циферблата 12-часового поля - в порядке часов: 12 стоит первым, как полночь и полдень. */
export const DIAL_HOURS: readonly number[] = [
  12,
  ...Array.from({ length: 11 }, (_, hour) => hour + 1),
]

/** Половины дня в списке AM/PM: 0 - до полудня, 1 - после. */
export const HALVES: readonly number[] = [0, 1]

export const DEFAULT_MINUTE_STEP = 5

/** Двоеточие между полями часа и минут. */
export const TIME_SEPARATOR = ':'

/** Минут в сутках: значение поля держится внутри них. */
export const DAY_MINUTES = 24 * 60
