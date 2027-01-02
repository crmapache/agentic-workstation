import type { Aim } from './computer-agent.types'
import { toScreen } from './computer-geometry'
import type { ShotFrame } from './computer-geometry'
import { SHOOT_AGAIN, windowsChangedAt } from './computer-seen'
import type { Seen, Glance } from './computer-seen'
import type { Point } from './computer.types'

/** Клавиатуре точка не нужна: под капсулой она не бьёт никогда, а сверяются окна перед ней. */
export const NOWHERE = (): Point[] => []

/** Куда бьёт мышь: точка снимка модели - точкой экрана. */
export const aimedAt = (at: Point) => (frame: ShotFrame) => [toScreen(frame, at.x, at.y)]

/**
 * Точки метки показа Walkthrough (ADR 0134) по снимку seen - в точках экрана. Снимок не годится для
 * действия (reason) или окна в точках метки поменялись - отказ словами: метка поверх другого окна
 * обманула бы человека. Ввод человека не помеха: слушая показ, он двигает мышь.
 */
export const aimOf = (
  seen: Seen | undefined,
  reason: string | null,
  now: Glance,
  pixels: readonly Point[],
): Aim => {
  if (reason || !seen) return { refusal: reason ?? SHOOT_AGAIN }

  const { frame } = seen
  const onScreen = (pixel: Point) => toScreen(frame, pixel.x, pixel.y)
  const changed = windowsChangedAt(seen, now, pixels.map(onScreen))

  return changed ? { refusal: changed } : { display: frame.display, toScreen: onScreen }
}
