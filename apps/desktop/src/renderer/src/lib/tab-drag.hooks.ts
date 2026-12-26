import { AUTO_SCROLL_EDGE_PX, AUTO_SCROLL_MAX_STEP_PX } from './drag-gesture.constants'
import { liveShift, autoScrollStep } from './drag-gesture.utils'
import { SWAP_GAP_PX } from './reorder-drag.constants'
import { useReorderDrag } from './reorder-drag.hooks'
import type { MoveItem, ReorderLayout } from './reorder-drag.types'
import { AXIS_KEYS } from './tab-drag.constants'
import type { TabSlot, DragAxis } from './tab-drag.types'
import { nextPlace, shiftsFor, clampOffset, landingOffset } from './tab-drag.utils'

/** Ряд вдоль оси: он сам и листается, поперёк него рука ничего не меняет. */
const rowLayout = (axis: DragAxis): ReorderLayout<TabSlot, number> => {
  const keys = AXIS_KEYS[axis]

  return {
    areaOf: (item) => {
      const list = item.closest<HTMLElement>('[data-tab-row]')

      return list && { list, scroller: list }
    },
    // С долями пикселя: соседи встанут ровно туда, где их потом нарисует новый порядок.
    slotOf: (id, node) => {
      const box = node.getBoundingClientRect()

      return { id, start: box[keys.start] - liveShift(node)[axis], size: box[keys.size] }
    },
    distance: (moved) => Math.abs(moved[axis]),
    clamp: (slots, from, moved) => clampOffset(slots, from, moved[axis]),
    nextPlace: (slots, from, current, offset) =>
      nextPlace(slots, from, current, offset, SWAP_GAP_PX),
    shiftsFor,
    landing: landingOffset,
    scrollStep: ({ scroller }, pointer) => {
      const rect = scroller.getBoundingClientRect()
      const step = autoScrollStep(
        pointer[axis],
        { left: rect[keys.start], right: rect[keys.end] },
        {
          before: scroller[keys.scroll],
          after: scroller[keys.scrollSize] - scroller[keys.clientSize] - scroller[keys.scroll],
        },
        AUTO_SCROLL_EDGE_PX,
        AUTO_SCROLL_MAX_STEP_PX,
      )

      return { x: 0, y: 0, [axis]: step }
    },
  }
}

const ROWS: Record<DragAxis, ReorderLayout<TabSlot, number>> = {
  x: rowLayout('x'),
  y: rowLayout('y'),
}

/**
 * Перетаскивание вкладок в одном ряду (проекты IDE, листы трекера) или иконок в одной группе
 * полосы окна (axis 'y', ADR 0112). Сам жест - useReorderDrag; ряду ставят data-tab-row, вкладке -
 * register и onPress. Активную вкладку жест не меняет.
 */
export const useTabRowDrag = (ids: readonly string[], move: MoveItem, axis: DragAxis = 'x') =>
  useReorderDrag(ids, move, ROWS[axis])
