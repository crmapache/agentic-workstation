import { SIDE_BUTTONS, SIDE_BUTTON_EVENTS } from './side-buttons.constants'

/**
 * Боковые кнопки мыши окно не замечает вовсе (ADR 0263): их держат приложения человека. Диктовка
 * слушает их по всей системе и нажатие не забирает, а окно принимало его за клик мимо - поле
 * ввода теряло фокус, и надиктованный текст уходил в никуда.
 */
const swallowSideButton = (event: MouseEvent) => {
  if (!SIDE_BUTTONS.has(event.button)) return

  // Фокус и выделение переносит mousedown, а отменённый pointerdown глушит его самого - поэтому
  // действие по умолчанию отменяется только у mouse-событий.
  if (event.type.startsWith('mouse') || event.type === 'auxclick') event.preventDefault()

  // Без stopImmediatePropagation: остальные слушатели окна в фазе перехвата (присутствие человека
  // для статистики) нажатие видят, а ниже окна - ни панели, ни редактор, ни терминал.
  event.stopPropagation()
}

/** Поставить один раз до первой отрисовки окна: слушает всё окно в фазе перехвата. */
export const installSideButtonGuard = (): void => {
  for (const type of SIDE_BUTTON_EVENTS) window.addEventListener(type, swallowSideButton, true)
}
