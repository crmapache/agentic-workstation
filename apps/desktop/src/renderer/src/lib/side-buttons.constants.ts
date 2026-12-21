/** Номера боковых кнопок мыши в событиях окна: 3 - «назад», 4 - «вперёд». */
export const SIDE_BUTTONS: ReadonlySet<number> = new Set([3, 4])

/**
 * Что делает нажатие кнопкой мыши в окне: pointer-события ловят «клик мимо» у панелей, mousedown
 * переносит фокус, mouseup шагает по истории, auxclick - клик не основной кнопкой.
 */
export const SIDE_BUTTON_EVENTS = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'auxclick',
] as const
