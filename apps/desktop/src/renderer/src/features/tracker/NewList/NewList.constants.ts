/** Схема недельного листа: карточек по дням двух недель; третий день - сегодня. */
export const WEEK_DEMO = [
  [2, 1, 3, 2, 1, 0, 0],
  [1, 2, 0, 1, 1, 0, 0],
] as const

export const WEEK_DEMO_TODAY = 3

/** Схема канбана: карточек в колонках; последняя - сделанного. */
export const BOARD_DEMO = [3, 2, 4] as const
