import type { GridSlot } from './grid-drag.types'
import type { DragPoint } from './reorder-drag.types'

const STILL: DragPoint = { x: 0, y: 0 }

/** Сдвиг из одного места в другое: левый верхний угол к левому верхнему. */
const between = (from: GridSlot | undefined, to: GridSlot | undefined): DragPoint =>
  from && to ? { x: to.x - from.x, y: to.y - from.y } : STILL

const within = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

/** Сдвиг несомой плитки под рукой, но в пределах сетки: за крайние ряды и колонки не уходит. */
export const clampInGrid = (
  slots: readonly GridSlot[],
  from: number,
  moved: DragPoint,
): DragPoint => {
  const carried = slots[from]

  if (!carried) return STILL

  const lefts = slots.map((slot) => slot.x)
  const tops = slots.map((slot) => slot.y)

  return {
    x: within(moved.x, Math.min(...lefts) - carried.x, Math.max(...lefts) - carried.x),
    y: within(moved.y, Math.min(...tops) - carried.y, Math.max(...tops) - carried.y),
  }
}

/**
 * Место, к которому несомая плитка ближе всего. Место меняется, только если новое ближе прежнего с
 * запасом gap: на границе рука дрожит, и соседи дрожали бы с ней. Пустой угол последнего ряда -
 * не место: ближе всего к нему последняя плитка.
 */
export const nextCell = (
  slots: readonly GridSlot[],
  from: number,
  current: number,
  offset: DragPoint,
  gap: number,
): number => {
  const carried = slots[from]

  if (!carried) return current

  const far = slots.map((slot) =>
    Math.hypot(slot.x - carried.x - offset.x, slot.y - carried.y - offset.y),
  )
  const nearest = far.indexOf(Math.min(...far))

  return (far[current] ?? Infinity) - (far[nearest] ?? 0) >= gap ? nearest : current
}

/**
 * Сдвиги соседей, уступивших место: каждый переезжает на место соседа рядом, из начала ряда - в
 * конец предыдущего и обратно.
 */
export const cellShifts = (
  slots: readonly GridSlot[],
  from: number,
  place: number,
): Record<string, DragPoint> => {
  const step = place > from ? -1 : 1
  const [first, last] = place > from ? [from + 1, place] : [place, from - 1]

  return Object.fromEntries(
    slots
      .map((slot, index) => [slot.id, between(slot, slots[index + step])] as const)
      .slice(first, last + 1),
  )
}

/** Сдвиг брошенной плитки до её нового места. */
export const cellLanding = (slots: readonly GridSlot[], from: number, place: number): DragPoint =>
  between(slots[from], slots[place])
