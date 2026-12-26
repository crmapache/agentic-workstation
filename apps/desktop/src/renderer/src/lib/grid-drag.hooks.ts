import { AUTO_SCROLL_EDGE_PX, AUTO_SCROLL_MAX_STEP_PX } from './drag-gesture.constants'
import { liveShift, autoScrollStep } from './drag-gesture.utils'
import type { GridSlot } from './grid-drag.types'
import { nextCell, cellShifts, cellLanding, clampInGrid } from './grid-drag.utils'
import { SWAP_GAP_PX } from './reorder-drag.constants'
import { useReorderDrag } from './reorder-drag.hooks'
import type { MoveItem, DragPoint, ReorderLayout } from './reorder-drag.types'

const GRID: ReorderLayout<GridSlot, DragPoint> = {
  areaOf: (item) => {
    const list = item.closest<HTMLElement>('[data-tile-grid]')
    const scroller = item.closest<HTMLElement>('[data-grid-scroll]')

    return list && scroller && { list, scroller }
  },
  slotOf: (id, node) => {
    const box = node.getBoundingClientRect()
    const shift = liveShift(node)

    return { id, x: box.left - shift.x, y: box.top - shift.y }
  },
  distance: (moved) => Math.hypot(moved.x, moved.y),
  clamp: clampInGrid,
  nextPlace: (slots, from, current, offset) => nextCell(slots, from, current, offset, SWAP_GAP_PX),
  shiftsFor: cellShifts,
  landing: cellLanding,
  // Страница листается, пока за её краем ещё есть плитки этой сетки: дальше нести некуда.
  scrollStep: ({ list, scroller }, pointer) => {
    const page = scroller.getBoundingClientRect()
    const grid = list.getBoundingClientRect()
    const step = autoScrollStep(
      pointer.y,
      { left: page.top, right: page.bottom },
      { before: page.top - grid.top, after: grid.bottom - page.bottom },
      AUTO_SCROLL_EDGE_PX,
      AUTO_SCROLL_MAX_STEP_PX,
    )

    return { x: 0, y: step }
  },
}

/**
 * Перетаскивание плиток внутри одной сетки (записи Vault в папке или разделе, ADR 0292). Сам жест -
 * useReorderDrag; сетке ставят data-tile-grid, листаемой странице - data-grid-scroll, плитке -
 * register и onPress. Ряды сетки - одной высоты (grid-auto-rows: 1fr): соседи переезжают на места,
 * снятые в начале жеста, и ряд, сменивший высоту, дёрнул бы их при посадке.
 */
export const useGridDrag = (ids: readonly string[], move: MoveItem) =>
  useReorderDrag(ids, move, GRID)
