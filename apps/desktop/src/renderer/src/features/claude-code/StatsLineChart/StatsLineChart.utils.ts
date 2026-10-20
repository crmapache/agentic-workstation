import { MAX_Y_TICKS } from './StatsLineChart.constants'

/** Наименьший из привычных шагов (1, 2, 5 от степени десяти), с которым делений не больше четырёх. */
export const tickStep = (top: number): number => {
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(top, Number.EPSILON) / MAX_Y_TICKS))

  for (const step of [1, 2, 5, 10]) {
    if (top / (step * magnitude) <= MAX_Y_TICKS) return step * magnitude
  }

  return 10 * magnitude
}

/** Верх шкалы: не ниже floor и целым числом шагов над самой большой цифрой. */
export const scaleTop = (values: readonly number[], floor: number): number => {
  const highest = Math.max(floor, ...values)
  const step = tickStep(highest)

  return Math.ceil(highest / step) * step
}

/** Деления шкалы от нуля до верха: шагами, а не сложением - десятые копят ошибку. */
export const ticksOf = (top: number): number[] => {
  const step = tickStep(top)
  const ticks: number[] = []

  for (let index = 0; index * step <= top * (1 + 1e-9); index += 1) {
    ticks.push(Math.round(index * step * 100) / 100)
  }

  return ticks
}

/**
 * Кривая через точки, которая не перелетает их: день с нулём остаётся на полу, а не
 * ныряет под него, как у обычного сплайна. Касательные - монотонные кубические
 * (Фрича-Карлсона), отрезки - кривые Безье.
 */
export const monotonePath = (points: readonly { x: number; y: number }[]): string => {
  const [first] = points

  if (!first) return ''
  if (points.length === 1) return `M${first.x} ${first.y}`

  const deltas = points.slice(1).map((point, index) => {
    const previous = points[index] ?? point
    const dx = point.x - previous.x

    return dx === 0 ? 0 : (point.y - previous.y) / dx
  })
  const slopes = points.map((_, index) => {
    const before = deltas[index - 1]
    const after = deltas[index]

    if (before === undefined) return after ?? 0
    if (after === undefined) return before

    return before * after <= 0 ? 0 : (before + after) / 2
  })

  deltas.forEach((delta, index) => {
    if (delta === 0) {
      slopes[index] = 0
      slopes[index + 1] = 0

      return
    }

    const alpha = (slopes[index] ?? 0) / delta
    const beta = (slopes[index + 1] ?? 0) / delta
    const norm = alpha * alpha + beta * beta

    if (norm > 9) {
      const scale = 3 / Math.sqrt(norm)

      slopes[index] = scale * alpha * delta
      slopes[index + 1] = scale * beta * delta
    }
  })

  return points.slice(1).reduce((path, point, index) => {
    const previous = points[index] ?? point
    const dx = (point.x - previous.x) / 3
    const out = (slopes[index] ?? 0) * dx
    const into = (slopes[index + 1] ?? 0) * dx

    return `${path} C${previous.x + dx} ${previous.y + out} ${point.x - dx} ${point.y - into} ${point.x} ${point.y}`
  }, `M${first.x} ${first.y}`)
}
