import type { MarkBox, MarkPoint, WalkthroughLit } from '@shared/walkthrough'

import {
  POINT_STEP,
  CUTOUT_RADIUS,
  SMOOTH_PASSES,
  CUTOUT_RADIUS_PER_PAD,
} from './WalkthroughMarks.constants'

/** Число с тремя знаками после точки: путь SVG короче, а глаз разницы не видит. */
const fixed = (value: number): string => String(Math.round(value * 1000) / 1000)

/**
 * Путь руки без дрожи (Чайкин): каждый отрезок заменяют две точки на его четвертях, начало и
 * конец остаются на месте. Пара проходов - и линия мышью выглядит проведённой рукой, а не ступенями.
 */
export const steadyPoints = (points: readonly MarkPoint[], passes = SMOOTH_PASSES): MarkPoint[] => {
  const first = points[0]
  const last = points.at(-1)

  if (passes <= 0 || points.length < 3 || !first || !last) return [...points]

  const middle = points.slice(1).flatMap((point, index) => {
    const previous = points[index] ?? point

    return [
      { x: previous.x * 0.75 + point.x * 0.25, y: previous.y * 0.75 + point.y * 0.25 },
      { x: previous.x * 0.25 + point.x * 0.75, y: previous.y * 0.25 + point.y * 0.75 },
    ]
  })

  return steadyPoints([first, ...middle.slice(1, -1), last], passes - 1)
}

/**
 * Сглаженный путь через точки: кривые идут через середины соседних отрезков (как маркер в
 * Shotter), без углов на изломах.
 */
export const smoothPath = (points: readonly MarkPoint[]): string => {
  const [first, ...rest] = points
  const last = rest.at(-1)

  if (!first || !last) return ''

  const parts = [`M${fixed(first.x)} ${fixed(first.y)}`]

  rest.slice(0, -1).forEach((point, index) => {
    const next = rest[index + 1] ?? last

    parts.push(
      `Q${fixed(point.x)} ${fixed(point.y)} ${fixed((point.x + next.x) / 2)} ${fixed((point.y + next.y) / 2)}`,
    )
  })
  parts.push(`L${fixed(last.x)} ${fixed(last.y)}`)

  return parts.join(' ')
}

/**
 * Затемнение всего окна с вырезами вокруг подсвеченных областей: внешний прямоугольник и
 * скруглённые вырезы, заливка по правилу evenodd. У одной подсветки путь всегда одной формы -
 * переход CSS по `d` ведёт вырез к новому месту плавно.
 */
export const spotlightPath = (
  width: number,
  height: number,
  lits: readonly Pick<WalkthroughLit, 'box' | 'pad'>[],
): string => {
  const holes = lits.map(({ box, pad }) => {
    const { x, y, width: w, height: h, radius: r } = cutoutOf(box, pad)

    return [
      `M${fixed(x + r)} ${fixed(y)}`,
      `H${fixed(x + w - r)}`,
      `A${fixed(r)} ${fixed(r)} 0 0 1 ${fixed(x + w)} ${fixed(y + r)}`,
      `V${fixed(y + h - r)}`,
      `A${fixed(r)} ${fixed(r)} 0 0 1 ${fixed(x + w - r)} ${fixed(y + h)}`,
      `H${fixed(x + r)}`,
      `A${fixed(r)} ${fixed(r)} 0 0 1 ${fixed(x)} ${fixed(y + h - r)}`,
      `V${fixed(y + r)}`,
      `A${fixed(r)} ${fixed(r)} 0 0 1 ${fixed(x + r)} ${fixed(y)}`,
      'Z',
    ].join(' ')
  })

  return [`M0 0 H${fixed(width)} V${fixed(height)} H0 Z`, ...holes].join(' ')
}

/**
 * Вырез вокруг области: с полем pad со всех сторон, скругление не больше половины стороны и не
 * больше CUTOUT_RADIUS_PER_PAD полей.
 */
export const cutoutOf = (box: MarkBox, pad: number): MarkBox & { radius: number } => {
  const width = box.width + pad * 2
  const height = box.height + pad * 2

  return {
    x: box.x - pad,
    y: box.y - pad,
    width,
    height,
    radius: Math.min(CUTOUT_RADIUS, pad * CUTOUT_RADIUS_PER_PAD, width / 2, height / 2),
  }
}

/** Следующая точка пути руки: ближе POINT_STEP к прошлой - не нужна. */
export const nextPoints = (points: readonly MarkPoint[], point: MarkPoint): MarkPoint[] => {
  const last = points.at(-1)

  if (!last) return [point]

  return Math.hypot(point.x - last.x, point.y - last.y) < POINT_STEP
    ? [...points]
    : [...points, point]
}
