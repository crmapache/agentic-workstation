import type { MarkBox, MarkPoint } from '@shared/walkthrough'

/**
 * Геометрия показа (ADR 0135, 0138): подсветка модели - область по двум углам (в пикселях её
 * снимка, потом в точках экрана), пометки человека - путь руки маркером в точках экрана.
 */

/** Прямоугольник по двум углам в любом порядке. */
export const boxOf = ([a, b]: readonly [MarkPoint, MarkPoint]): MarkBox => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
})

/** Рамка точек; точек нет - пустая рамка в нуле. */
export const boundsOf = (points: readonly MarkPoint[]): MarkBox => {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 }

  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)

  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

const centerOf = ({ x, y, width, height }: MarkBox): MarkPoint => ({
  x: x + width / 2,
  y: y + height / 2,
})

/** Точки, по которым видно, что подсветка ещё на своём месте: окна в них не поменялись. */
export const boxAnchors = (box: MarkBox): MarkPoint[] => [
  centerOf(box),
  { x: box.x, y: box.y },
  { x: box.x + box.width, y: box.y + box.height },
]

/** Пометка маркером по форме: петля вокруг места, линия (под текстом или по нему) или мазок. */
export type MarkShape = 'loop' | 'line' | 'area'

/** Длина пути руки. */
const lengthOf = (points: readonly MarkPoint[]): number =>
  points.reduce((sum, point, index) => {
    const previous = points[index - 1] ?? point

    return sum + Math.hypot(point.x - previous.x, point.y - previous.y)
  }, 0)

/** Насколько путь отходит от прямой между началом и концом. */
const bendOf = (points: readonly MarkPoint[]): number => {
  const first = points[0]
  const last = points.at(-1)

  if (!first || !last) return 0

  const dx = last.x - first.x
  const dy = last.y - first.y
  const chord = Math.hypot(dx, dy) || 1

  return Math.max(
    ...points.map((point) => Math.abs((point.x - first.x) * dy - (point.y - first.y) * dx) / chord),
  )
}

/** Петля: конец вернулся к началу, а путь обошёл место вокруг. */
const LOOP_GAP = 0.35
const LOOP_LENGTH = 2

/** Линия: отходит от прямой не больше этой доли длины (и не меньше LINE_BEND_MIN точек). */
const LINE_BEND = 0.15
const LINE_BEND_MIN = 12

/**
 * Что человек сделал маркером (ADR 0138): инструмент один, и обвёл он, подчеркнул или закрасил,
 * видно только по форме пути. Модели это подсказка, а смотрит она крупный план.
 */
export const shapeOf = (points: readonly MarkPoint[]): MarkShape => {
  const first = points[0]
  const last = points.at(-1)

  if (!first || !last) return 'area'

  const { width, height } = boundsOf(points)
  const size = Math.max(width, height)
  const gap = Math.hypot(last.x - first.x, last.y - first.y)

  if (gap <= size * LOOP_GAP && lengthOf(points) >= size * LOOP_LENGTH) return 'loop'

  if (bendOf(points) <= Math.max(LINE_BEND_MIN, gap * LINE_BEND)) return 'line'

  return 'area'
}

/** То же для пометки человека: середина её рамки. */
export const strokeAnchors = (points: readonly MarkPoint[]): MarkPoint[] => [
  centerOf(boundsOf(points)),
]

/** Поля крупного плана вокруг пометки: видно, что рядом, но не весь экран. */
const CLOSE_UP_PAD = 24

/** Над линией - строка текста, которую подчеркнули: столько точек вверх. */
const UNDERLINED_LINE = 44

/**
 * Где на экране смотреть пометку крупно (в точках экрана): рамка с полями, у линии - ещё и строка
 * над ней (подчёркнутое; закрашенное по тексту попадает и так).
 */
export const closeUpOf = (points: readonly MarkPoint[]): MarkBox => {
  const box = boundsOf(points)
  const above = shapeOf(points) === 'line' ? UNDERLINED_LINE : 0

  return {
    x: box.x - CLOSE_UP_PAD,
    y: box.y - CLOSE_UP_PAD - above,
    width: box.width + CLOSE_UP_PAD * 2,
    height: box.height + CLOSE_UP_PAD * 2 + above,
  }
}

const at = (point: MarkPoint): string => `(${Math.round(point.x)}, ${Math.round(point.y)})`

/** Пометка человека словами для модели; точки - пиксели её снимка. */
export const strokeText = (pixels: readonly MarkPoint[]): string => {
  const first = pixels[0] ?? { x: 0, y: 0 }
  const last = pixels.at(-1) ?? first
  const box = boundsOf(pixels)
  const area = `${at(box)}-${at({ x: box.x + box.width, y: box.y + box.height })}`
  const shape = shapeOf(pixels)

  if (shape === 'loop') return `circled the area ${area} with the marker`

  if (shape === 'line') {
    return `drew a marker line from ${at(first)} to ${at(last)} - it underlines or highlights what is there`
  }

  return `marked over the area ${area} with the marker`
}

/**
 * Пометка, которую стоит хранить: не случайный щелчок, а заметный размах.
 */
export const isDrawn = (points: readonly MarkPoint[]): boolean => {
  const { width, height } = boundsOf(points)

  return points.length >= 2 && Math.max(width, height) >= 8
}
