import type { Placement } from '@floating-ui/react'

import type { TooltipPlacement } from './Tooltip.types'

/**
 * Задержка до показа и до скрытия, мс. Появляется с задержкой: проскочивший мимо курсор
 * подсказку не зажжёт. Исчезает сразу: ушёл с кнопки - подсказка не висит над соседом.
 */
export const TOOLTIP_DELAY = { open: 450, close: 0 }

/**
 * Сколько после закрытия подсказки соседняя открывается без задержки, мс. Ведут рукой по
 * полосе иконок - подписи сменяют друг друга сразу, а не ждут каждая заново.
 */
export const TOOLTIP_GROUP_TIMEOUT_MS = 400

/** Стрелка: ширина основания, высота и скругление кончика, px. */
export const TIP_ARROW_WIDTH = 12
export const TIP_ARROW_HEIGHT = 6
export const TIP_ARROW_TIP_RADIUS = 1.5

/** Толщина обводки стрелки - как рамка подсказки (--border-width), px. */
export const TIP_ARROW_STROKE = 1

/** Зазор между кончиком стрелки и элементом, px. */
export const TIP_GAP = 2

/** Подсказка не подходит к краю окна ближе этого, px. */
export const TIP_EDGE_PADDING = 6

/** Стрелка не заходит на скруглённый угол подсказки (--radius-md), px. */
export const TIP_ARROW_EDGE = 7

/** Сторона подсказки - сторона Floating UI. Окно IDE только слева направо: start - слева. */
export const TIP_PLACEMENTS: Record<TooltipPlacement, Placement> = {
  top: 'top',
  bottom: 'bottom',
  start: 'left',
  end: 'right',
}
