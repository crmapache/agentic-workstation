import type { Frame } from '../computer/screen-settle'

/**
 * Что нарисовано на кадре экрана (ADR 0246): элементы, к которым подгоняется подсветка. Всё, что
 * видно глазу, отличается от соседнего пикселя - буква, значок, линия, край заливки; ровная
 * подложка любого цвета - нет. Такие пиксели собираются в клетки размером примерно в точку, а
 * клетки, что касаются друг друга, - в элементы: буквы слова сливаются, слова через пробел - нет.
 */

/** Прямоугольник в пикселях кадра, края включительно. */
export type PixelRect = { x0: number; y0: number; x1: number; y1: number }

/** Элемент: рамка его пикселей и рамки его клеток (по ним видно, где он на самом деле). */
export type Atom = { box: PixelRect; cells: PixelRect[] }

/**
 * Перепад соседних пикселей (сумма по трём каналам), с которого это край: текст и рамки - да,
 * тень, размытый фон и подложка карточки, едва отличная от страницы, - нет.
 */
const INK_STEP = 36

/** Перепад двух пикселей кадра BGRA по трём цветовым каналам. */
const stepOf = (bitmap: Buffer, a: number, b: number): number =>
  Math.abs((bitmap[a] ?? 0) - (bitmap[b] ?? 0)) +
  Math.abs((bitmap[a + 1] ?? 0) - (bitmap[b + 1] ?? 0)) +
  Math.abs((bitmap[a + 2] ?? 0) - (bitmap[b + 2] ?? 0))

/** Пиксели на краях нарисованного: 1 - край, оба пикселя перепада. */
const inkOf = ({ bitmap, width, height }: Frame): Uint8Array => {
  const ink = new Uint8Array(width * height)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * width + x

      if (x + 1 < width && stepOf(bitmap, at * 4, (at + 1) * 4) >= INK_STEP) {
        ink[at] = 1
        ink[at + 1] = 1
      }

      if (y + 1 < height && stepOf(bitmap, at * 4, (at + width) * 4) >= INK_STEP) {
        ink[at] = 1
        ink[at + width] = 1
      }
    }
  }

  return ink
}

/** Клетки кадра: у каждой - рамка её нарисованных пикселей; пустая - x0 = -1. */
const cellsOf = (frame: Frame, size: number) => {
  const ink = inkOf(frame)
  const cols = Math.ceil(frame.width / size)
  const rows = Math.ceil(frame.height / size)
  const rects = new Int32Array(cols * rows * 4).fill(-1)

  for (let y = 0; y < frame.height; y += 1) {
    for (let x = 0; x < frame.width; x += 1) {
      if (ink[y * frame.width + x] !== 1) continue

      const at = (Math.floor(y / size) * cols + Math.floor(x / size)) * 4

      if (rects[at] === -1) {
        rects.set([x, y, x, y], at)
      } else {
        rects[at] = Math.min(rects[at] ?? x, x)
        rects[at + 1] = Math.min(rects[at + 1] ?? y, y)
        rects[at + 2] = Math.max(rects[at + 2] ?? x, x)
        rects[at + 3] = Math.max(rects[at + 3] ?? y, y)
      }
    }
  }

  return { cols, rows, rects }
}

const NEIGHBOURS = [-1, 0, 1]

/**
 * Элементы кадра: клетки с нарисованным, соседние по стороне или углу, - один элемент. size -
 * сторона клетки в пикселях (около точки экрана): так буквы одного слова сливаются, а пробел между
 * словами их разделяет.
 */
export const inkAtoms = (frame: Frame, size: number): Atom[] => {
  const { cols, rows, rects } = cellsOf(frame, size)
  const seen = new Uint8Array(cols * rows)
  const atoms: Atom[] = []
  const rectAt = (cell: number): PixelRect => ({
    x0: rects[cell * 4] ?? 0,
    y0: rects[cell * 4 + 1] ?? 0,
    x1: rects[cell * 4 + 2] ?? 0,
    y1: rects[cell * 4 + 3] ?? 0,
  })

  for (let start = 0; start < cols * rows; start += 1) {
    if (seen[start] === 1 || rects[start * 4] === -1) continue

    const stack = [start]
    const cells: PixelRect[] = []

    seen[start] = 1

    for (let cell = stack.pop(); cell !== undefined; cell = stack.pop()) {
      const col = cell % cols
      const row = Math.floor(cell / cols)

      cells.push(rectAt(cell))

      for (const dy of NEIGHBOURS) {
        for (const dx of NEIGHBOURS) {
          const x = col + dx
          const y = row + dy
          const next = y * cols + x

          if (x < 0 || y < 0 || x >= cols || y >= rows || seen[next] === 1) continue
          if (rects[next * 4] === -1) continue

          seen[next] = 1
          stack.push(next)
        }
      }
    }

    atoms.push({ box: cells.reduce(unite), cells })
  }

  return atoms
}

/** Площадь в пикселях. */
export const areaOf = (rect: PixelRect): number => (rect.x1 - rect.x0 + 1) * (rect.y1 - rect.y0 + 1)

/** Площадь пересечения; не пересекаются - 0. */
export const overlapOf = (a: PixelRect, b: PixelRect): number => {
  const width = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 1
  const height = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 1

  return width > 0 && height > 0 ? width * height : 0
}

/** Рамка двух рамок. */
export const unite = (a: PixelRect, b: PixelRect): PixelRect => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
})

/**
 * Зазор между рамками - как далеко надо раздвинуть одну во все стороны, чтобы задеть другую;
 * пересекаются - 0. Так вырез с полем p задевает соседа, когда зазор меньше p.
 */
export const gapOf = (a: PixelRect, b: PixelRect): number =>
  Math.max(a.x0 - b.x1 - 1, b.x0 - a.x1 - 1, a.y0 - b.y1 - 1, b.y0 - a.y1 - 1, 0)

/** inner лежит внутри outer и не касается его краёв: содержимое блока, а не сам блок. */
export const isInside = (inner: PixelRect, outer: PixelRect): boolean =>
  inner.x0 > outer.x0 && inner.y0 > outer.y0 && inner.x1 < outer.x1 && inner.y1 < outer.y1

/** inner в пределах outer, края могут совпадать. */
export const isWithin = (inner: PixelRect, outer: PixelRect): boolean =>
  inner.x0 >= outer.x0 && inner.y0 >= outer.y0 && inner.x1 <= outer.x1 && inner.y1 <= outer.y1
