import { unite, areaOf, isInside, overlapOf } from './walkthrough-ink'
import type { Atom, PixelRect } from './walkthrough-ink'

/**
 * Что светить из того, что под рамкой модели (ADR 0246). Текст решается строками: слова одной
 * строки идут вместе, и строка, которую рамка задела только краем, остаётся снаружи целиком - даже
 * её точка или кавычка, попавшие внутрь. Строка, накрытая на большую часть ширины, берётся целиком:
 * рамка кончилась раньше неё. Блок (рамка или заливка вокруг других элементов) - целиком, если
 * обнимает своё содержимое плотно; просторный блок светится содержимым. Рамка кнопки или поля
 * вплотную вокруг подсвеченного - вырез по ней.
 */

/** Строку берём, если рамка накрыла её по высоте не меньше этой доли: меньше - задела краем. */
const LINE_HEIGHT_SHARE = 0.5

/** Строку, накрытую по ширине на эту долю, берём целиком. */
const LINE_WIDTH_SHARE = 0.6

/** Из строки, накрытой не целиком, - слова, накрытые по ширине хотя бы на эту долю. */
const WORD_SHARE = 0.5

/** Блок берётся, если внутри рамки модели не меньше этой доли его площади. */
const BLOCK_SHARE = 0.5

/** Слова одной строки: зазор не шире этой доли высоты слова и не шире WORD_GAP точек. */
const WORD_GAP_SHARE = 0.6
const WORD_GAP = 12

/**
 * Блок с полем шире LOOSE вокруг своего содержимого - просторный: светится содержимое. Но если с
 * какой-то стороны содержимое ближе SNUG, это не блок с полями, а сплошная фигура: контур жирной
 * «9» обнимает свою дырку на толщину штриха, а у плашки текст отступает от края на поле.
 */
const LOOSE = 20
const SNUG = 6

/**
 * Выше этого - не строка текста, а рамка, линия или картинка: в строки не собирается (рамка
 * карточки, обрезанная краем кадра, склеила бы с собой весь текст рядом) и берётся, как блок.
 */
const LINE_MAX = 48

/** Рамка вокруг подсвеченного с отступом не шире этого со всех сторон - кнопка или поле: вырез по ней. */
const FRAME_SNAP = 16

const widthOf = (rect: PixelRect): number => rect.x1 - rect.x0 + 1
const heightOf = (rect: PixelRect): number => rect.y1 - rect.y0 + 1

/** Общая часть двух отрезков, концы включительно. */
const spanOverlap = (a0: number, a1: number, b0: number, b1: number): number =>
  Math.max(0, Math.min(a1, b1) - Math.max(a0, b0) + 1)

/** Какую долю ширины (x) или высоты (y) рамки накрывает рамка модели. */
const shareOf = (rect: PixelRect, model: PixelRect, axis: 'x' | 'y'): number =>
  axis === 'x'
    ? spanOverlap(rect.x0, rect.x1, model.x0, model.x1) / widthOf(rect)
    : spanOverlap(rect.y0, rect.y1, model.y0, model.y1) / heightOf(rect)

/** Рамка элементов; элементов нет - null. */
const unionOf = (atoms: readonly Atom[]): PixelRect | null =>
  atoms.reduce<PixelRect | null>((all, atom) => (all ? unite(all, atom.box) : atom.box), null)

/** Пустое место между краями блока и его содержимым - по четырём сторонам. */
const marginsOf = (outer: PixelRect, inner: PixelRect): number[] => [
  inner.x0 - outer.x0,
  inner.y0 - outer.y0,
  outer.x1 - inner.x1,
  outer.y1 - inner.y1,
]

/** Блок просторный: поле с одной стороны шире LOOSE, а со всех - шире SNUG. */
const isLoose = (outer: PixelRect, inner: PixelRect, scale: number): boolean => {
  const margins = marginsOf(outer, inner)

  return Math.max(...margins) > LOOSE * scale && Math.min(...margins) > SNUG * scale
}

/** Слова одной строки рядом: на одной высоте и через зазор не шире пробела. */
const isSameLine = (a: PixelRect, b: PixelRect, scale: number): boolean => {
  const gap = Math.max(0, b.x0 - a.x1 - 1, a.x0 - b.x1 - 1)
  const shared = spanOverlap(a.y0, a.y1, b.y0, b.y1)
  const reach = Math.min(WORD_GAP * scale, WORD_GAP_SHARE * Math.max(heightOf(a), heightOf(b)))

  return shared >= Math.min(heightOf(a), heightOf(b)) / 2 && gap <= reach
}

/** Строки: слова и значки рядом на одной высоте - вместе. */
const linesOf = (atoms: readonly Atom[], scale: number): Atom[][] => {
  const sorted = [...atoms].sort((a, b) => a.box.x0 - b.box.x0)
  const parent = sorted.map((_, index) => index)
  const rootOf = (index: number): number => {
    let at = index

    while (parent[at] !== at) at = parent[at] ?? at

    return at
  }

  sorted.forEach((atom, index) => {
    for (let next = index + 1; next < sorted.length; next += 1) {
      const other = sorted[next]

      if (!other || other.box.x0 - atom.box.x1 - 1 > WORD_GAP * scale) break

      if (isSameLine(atom.box, other.box, scale)) parent[rootOf(next)] = rootOf(index)
    }
  })

  const lines = new Map<number, Atom[]>()

  sorted.forEach((atom, index) => {
    const root = rootOf(index)

    lines.set(root, [...(lines.get(root) ?? []), atom])
  })

  return [...lines.values()]
}

/**
 * Текст под рамкой: строки, накрытые по высоте, - целиком или накрытыми словами. Строка, которая
 * уходит за край кадра (isCut), длиннее видного: целиком её не взять, только накрытые слова.
 */
const pickText = (
  atoms: readonly Atom[],
  model: PixelRect,
  scale: number,
  isCut: (atom: Atom) => boolean,
): Atom[] =>
  linesOf(atoms, scale).flatMap((line) => {
    const box = unionOf(line)

    if (!box || shareOf(box, model, 'y') < LINE_HEIGHT_SHARE) return []

    const isWhole = !line.some(isCut) && shareOf(box, model, 'x') >= LINE_WIDTH_SHARE

    return line.filter(
      (atom) => !isCut(atom) && (isWhole || shareOf(atom.box, model, 'x') >= WORD_SHARE),
    )
  })

/** Рамка кнопки или поля вплотную вокруг подсвеченного - до самой внешней такой. */
const snapToFrame = (lit: PixelRect, blocks: readonly Atom[], scale: number): PixelRect => {
  const around = blocks
    .filter(
      (block) =>
        isInside(lit, block.box) && Math.max(...marginsOf(block.box, lit)) <= FRAME_SNAP * scale,
    )
    .sort((a, b) => areaOf(a.box) - areaOf(b.box))[0]

  return around ? snapToFrame(around.box, blocks, scale) : lit
}

/** Элементы, отсортированные по левому краю: что внутри блока, ищется по его отрезку, а не перебором. */
const insideOf = (block: Atom, byX: readonly Atom[], first = false): Atom[] => {
  let low = 0
  let high = byX.length

  while (low < high) {
    const middle = (low + high) >> 1

    if ((byX[middle]?.box.x0 ?? 0) <= block.box.x0) low = middle + 1
    else high = middle
  }

  const inside: Atom[] = []

  for (let at = low; at < byX.length; at += 1) {
    const other = byX[at]

    if (!other || other.box.x0 >= block.box.x1) break

    if (isInside(other.box, block.box)) {
      inside.push(other)

      if (first) break
    }
  }

  return inside
}

/**
 * Что светить: рамка в пикселях кадра; под рамкой модели ничего - null. isCut - элемент уходит за
 * край кадра: его размер не известен, и светить его нельзя.
 */
export const pickLit = (
  atoms: readonly Atom[],
  model: PixelRect,
  scale: number,
  isCut: (atom: Atom) => boolean,
): PixelRect | null => {
  const byX = [...atoms].sort((a, b) => a.box.x0 - b.box.x0)
  const isTall = (atom: Atom) => heightOf(atom.box) > LINE_MAX * scale
  const blocks = atoms.filter(
    (atom) => !isCut(atom) && (isTall(atom) || insideOf(atom, byX, true).length > 0),
  )
  const isBlock = new Set(blocks)
  const text = pickText(
    atoms.filter((atom) => !isBlock.has(atom) && !isTall(atom)),
    model,
    scale,
    isCut,
  )
  const whole = blocks.filter((block) => {
    const content = unionOf(insideOf(block, byX))

    return (
      overlapOf(block.box, model) / areaOf(block.box) >= BLOCK_SHARE &&
      (!content || !isLoose(block.box, content, scale))
    )
  })
  const lit = unionOf([...text, ...whole])

  return lit && snapToFrame(lit, blocks, scale)
}
