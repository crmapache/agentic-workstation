import { MARKER_STROKE } from '../WalkthroughMarks.constants'
import styles from '../WalkthroughMarks.module.scss'
import type { StrokeShapeProps } from '../WalkthroughMarks.types'
import { smoothPath, steadyPoints } from '../WalkthroughMarks.utils'

/**
 * Пометка человека маркером (ADR 0138): путь его руки без дрожи, широкой полупрозрачной линией с
 * круглыми концами - текст под ней читается. Обвёл, подчеркнул или закрасил - решает он сам.
 * Путь - один, поэтому там, где линия пересекает себя, цвет не густеет. live - он ведёт её сейчас.
 */
export const StrokeShape = ({ stroke, live = false }: StrokeShapeProps) => {
  if (stroke.points.length === 0) return null

  return (
    <path
      className={live ? styles.live : styles.shown}
      d={smoothPath(steadyPoints(stroke.points))}
      strokeWidth={MARKER_STROKE}
    />
  )
}
