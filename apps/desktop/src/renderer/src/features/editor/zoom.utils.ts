import { ZOOM_EPSILON, WHEEL_ZOOM_SPEED, WHEEL_DELTA_LIMIT } from './zoom.constants'

/**
 * Шкала масштаба вида (картинка, PDF): ступени кнопок «крупнее» и «мельче» по возрастанию и
 * пределы, за которые не уводят ни кнопки, ни щипок.
 */
export type ZoomRange = { steps: readonly number[]; min: number; max: number }

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Масштаб в пределах шкалы. */
export const clampScale = (scale: number, { min, max }: ZoomRange): number => clamp(scale, min, max)

/** Следующая ступень масштаба крупнее (direction 1) или мельче (-1), чем сейчас. */
export const zoomStep = (scale: number, direction: 1 | -1, { steps, min, max }: ZoomRange) =>
  direction > 0
    ? (steps.find((step) => step > scale + ZOOM_EPSILON) ?? max)
    : (steps.findLast((step) => step < scale - ZOOM_EPSILON) ?? min)

/** Масштаб после щипка или колеса с ⌘: вверх (deltaY < 0) - крупнее, плавно. */
export const wheelScale = (scale: number, deltaY: number, range: ZoomRange): number =>
  clampScale(
    scale * Math.exp(-clamp(deltaY, -WHEEL_DELTA_LIMIT, WHEEL_DELTA_LIMIT) * WHEEL_ZOOM_SPEED),
    range,
  )

/** Масштаб словами: 0.5 - «50%». */
export const zoomPercent = (scale: number): string => `${Math.round(scale * 100)}%`
