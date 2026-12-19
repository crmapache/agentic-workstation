/**
 * Правила рисунка логотипов сервисов (ADR 0254): одна сетка, одни линии, одна величина. Их держит
 * генератор, а не глаз: логотип, нарисованный крупнее, смещённый или залитый, рядом с остальными
 * читается чужим. Всё меряется по настоящим границам линий, а не по числам в атрибутах.
 */

/** Толщина линии, с которой значок стоит в плашке (PLAQUE_ICON_STROKE_WIDTH). */
const STROKE = 1.75

/** Линия вместе с толщиной не выходит за это поле сетки 24 на 24. */
const BOUNDS = { min: 1, max: 23 }

/** Большая сторона рисунка: мельче - значок теряется среди соседей. */
const MIN_SIDE = 16

/** Насколько середина рисунка может уйти от середины сетки. */
const MAX_OFF_CENTER = 1

const MAX_NODES = 7

/** Залитая деталь (глаз, точка, треугольник) - не крупнее этого: набор контурный. */
const MAX_FILLED = 5

const SHAPE_ATTRIBUTES = {
  path: ['d'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'],
  polyline: ['points'],
  polygon: ['points'],
}

const PARAMETERS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }

const CURVE_STEPS = 24

const numbersOf = (text) =>
  (text.match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) ?? []).map(Number)

/** Числа дуги: флаги пишут слитно («a2 2 0 012 2»), поэтому разбор по одному параметру. */
const arcNumbers = (text) => {
  const numbers = []
  let rest = text

  while (rest.trim().replace(/^[\s,]+/, '')) {
    rest = rest.replace(/^[\s,]+/, '')

    const isFlag = numbers.length % 7 === 3 || numbers.length % 7 === 4
    const match = isFlag
      ? rest.match(/^[01]/)
      : rest.match(/^[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/i)

    if (!match) throw new Error(`дуга не разбирается: «${text}»`)

    numbers.push(Number(match[0]))
    rest = rest.slice(match[0].length)
  }

  return numbers
}

/** Точки дуги эллипса от from до to (перевод в центр - по приложению F.6 к SVG). */
const arcPoints = (from, [rx0, ry0, rotation, large, sweep, x, y]) => {
  const [x1, y1] = from
  let rx = Math.abs(rx0)
  let ry = Math.abs(ry0)

  if (!rx || !ry) return [[x, y]]

  const phi = (rotation * Math.PI) / 180
  const cos = Math.cos(phi)
  const sin = Math.sin(phi)
  const dx = (x1 - x) / 2
  const dy = (y1 - y) / 2
  const px = cos * dx + sin * dy
  const py = -sin * dx + cos * dy
  const scale = (px / rx) ** 2 + (py / ry) ** 2

  if (scale > 1) {
    rx *= Math.sqrt(scale)
    ry *= Math.sqrt(scale)
  }

  const square = (rx * ry) ** 2 - (rx * py) ** 2 - (ry * px) ** 2
  const root = Math.sqrt(Math.max(0, square / ((rx * py) ** 2 + (ry * px) ** 2)))
  const sign = large === sweep ? -1 : 1
  const cx = (sign * root * rx * py) / ry
  const cy = (-sign * root * ry * px) / rx
  const start = Math.atan2((py - cy) / ry, (px - cx) / rx)
  let delta = Math.atan2((-py - cy) / ry, (-px - cx) / rx) - start

  if (sweep && delta < 0) delta += 2 * Math.PI
  if (!sweep && delta > 0) delta -= 2 * Math.PI

  return Array.from({ length: CURVE_STEPS }, (_, index) => {
    const angle = start + (delta * (index + 1)) / CURVE_STEPS
    const ex = rx * Math.cos(angle) + cx
    const ey = ry * Math.sin(angle) + cy

    return [cos * ex - sin * ey + (x1 + x) / 2, sin * ex + cos * ey + (y1 + y) / 2]
  })
}

/** Точки кривой Безье по её опорным точкам любой степени. */
const bezierPoints = (points) =>
  Array.from({ length: CURVE_STEPS }, (_, index) => {
    const t = (index + 1) / CURVE_STEPS
    let level = points

    while (level.length > 1) {
      level = level
        .slice(1)
        .map(([x, y], at) => [level[at][0] * (1 - t) + x * t, level[at][1] * (1 - t) + y * t])
    }

    return level[0]
  })

/** Точки, через которые идёт линия пути: кривые и дуги - частыми точками. */
const pathPoints = (d) => {
  const points = []
  let current = [0, 0]
  let start = [0, 0]
  let control = null
  let last = ''

  const add = (list) => {
    points.push(...list)
    current = list.at(-1)
  }

  for (const [, letter, text] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const command = letter.toUpperCase()
    const size = PARAMETERS[command]

    if (size === undefined) throw new Error(`незнакомая команда пути «${letter}»`)

    if (command === 'Z') {
      current = start
      last = command
      continue
    }

    const numbers = command === 'A' ? arcNumbers(text) : numbersOf(text)

    if (!numbers.length || numbers.length % size) throw new Error(`команда «${letter}» без чисел`)

    for (let at = 0; at < numbers.length; at += size) {
      const [x, y] = current
      const isRelative = letter !== command
      const raw = numbers.slice(at, at + size)
      const pairs = []

      for (let pair = 0; pair + 1 < raw.length; pair += 2)
        pairs.push(isRelative ? [raw[pair] + x, raw[pair + 1] + y] : [raw[pair], raw[pair + 1]])

      const mirrored = (after) =>
        control && after.includes(last) ? [2 * x - control[0], 2 * y - control[1]] : [x, y]

      if (command === 'M' && at === 0) {
        add(pairs)
        start = current
      } else if (command === 'M' || command === 'L') add(pairs)
      else if (command === 'H') add([[isRelative ? raw[0] + x : raw[0], y]])
      else if (command === 'V') add([[x, isRelative ? raw[0] + y : raw[0]]])
      else if (command === 'A') {
        const to = isRelative ? [raw[5] + x, raw[6] + y] : [raw[5], raw[6]]

        add(arcPoints(current, [...raw.slice(0, 5), ...to]))
      } else {
        const bent =
          command === 'S'
            ? [mirrored('CS'), ...pairs]
            : command === 'T'
              ? [mirrored('QT'), ...pairs]
              : pairs

        control = bent.at(-2)
        add(bezierPoints([current, ...bent]))
      }

      last = command
    }
  }

  return points
}

/** Рамка элемента по его линии, без толщины. */
const boxOf = ([tag, a]) => {
  const pairs = (text) => {
    const numbers = numbersOf(text)

    return numbers.flatMap((x, index) => (index % 2 ? [] : [[x, numbers[index + 1]]]))
  }
  const points = {
    path: () => pathPoints(a.d),
    circle: () => [
      [a.cx - a.r, a.cy - a.r],
      [a.cx + a.r, a.cy + a.r],
    ],
    ellipse: () => [
      [a.cx - a.rx, a.cy - a.ry],
      [a.cx + a.rx, a.cy + a.ry],
    ],
    rect: () => [
      [a.x, a.y],
      [a.x + a.width, a.y + a.height],
    ],
    line: () => [
      [a.x1, a.y1],
      [a.x2, a.y2],
    ],
    polyline: () => pairs(a.points),
    polygon: () => pairs(a.points),
  }[tag]()
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)

  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  }
}

const NUMERIC = new Set(['path', 'polyline', 'polygon'])

/** Что в элементе не по правилам: тег, атрибуты, заливка. */
const nodeProblems = ([tag, attributes]) => {
  const allowed = SHAPE_ATTRIBUTES[tag]

  if (!allowed) return [`элемент <${tag}> в наборе не рисуют`]

  const extra = Object.keys(attributes).filter((name) => !allowed.includes(name) && name !== 'fill')
  const problems = extra.map((name) => `<${tag}>: лишний атрибут ${name}`)

  if (!NUMERIC.has(tag)) {
    for (const name of allowed) {
      if (attributes[name] !== undefined && typeof attributes[name] !== 'number')
        problems.push(`<${tag}>: ${name} - не число`)
    }
  }

  if (attributes.fill !== undefined && attributes.fill !== 'currentColor')
    problems.push(`<${tag}>: заливка бывает только currentColor`)

  return problems
}

/** Всё, что в рисунке не по правилам набора; пусто - рисунок годится. */
export const grammarProblems = (nodes) => {
  if (!nodes.length || nodes.length > MAX_NODES)
    return [`элементов ${nodes.length}, можно от 1 до ${MAX_NODES}`]

  const problems = nodes.flatMap(nodeProblems)

  if (problems.length) return problems

  const boxes = nodes.map(boxOf)

  nodes.forEach(([tag, attributes], index) => {
    const box = boxes[index]
    const side = Math.max(box.right - box.left, box.bottom - box.top)

    if (attributes.fill && side > MAX_FILLED)
      problems.push(`<${tag}>: заливка ${side.toFixed(1)}, можно до ${MAX_FILLED}`)
  })

  const left = Math.min(...boxes.map((box) => box.left)) - STROKE / 2
  const right = Math.max(...boxes.map((box) => box.right)) + STROKE / 2
  const top = Math.min(...boxes.map((box) => box.top)) - STROKE / 2
  const bottom = Math.max(...boxes.map((box) => box.bottom)) + STROKE / 2
  const edges = [left, top, right, bottom].map((edge) => edge.toFixed(2)).join(' ')

  if (Math.min(left, top) < BOUNDS.min || Math.max(right, bottom) > BOUNDS.max)
    problems.push(`рамка ${edges} выходит за ${BOUNDS.min}-${BOUNDS.max}`)
  if (Math.max(right - left, bottom - top) < MIN_SIDE)
    problems.push(`рамка ${edges} мельче ${MIN_SIDE}`)
  if (
    Math.abs((left + right) / 2 - 12) > MAX_OFF_CENTER ||
    Math.abs((top + bottom) / 2 - 12) > MAX_OFF_CENTER
  )
    problems.push(`рамка ${edges} не по центру`)

  return problems
}
