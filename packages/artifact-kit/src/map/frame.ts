import type { MapFrame } from '../schema/document.ts'
import type { Ring, Country } from './atlas.ts'
import { mercator } from './mercator.ts'

/**
 * Кусок карты под точки: рамка вокруг них с запасом, страны обрезаны по рамке и упрощены до того,
 * что видно глазом. Считает IDE при сохранении - атлас мира остаётся у неё, на страницу едет
 * десяток килобайт контура.
 */
interface Place {
  lat: number
  lon: number
}

const WIDTH = 1000
/** Самая вытянутая и самая квадратная рамка: на странице карта стоит плиткой, а не лентой. */
const RATIO = { min: 1.2, max: 1.85 }
const RAD = Math.PI / 180

const boundsOf = (points: readonly Place[]) => {
  const xs = points.map((point) => point.lon * RAD)
  const ys = points.map((point) => mercator(point.lat))
  const middle = {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  }
  // Одно место - показать окрестность в пару сотен километров, а не точку на пустом листе.
  const least = 2.6 * RAD
  let width = Math.max(least, (Math.max(...xs) - Math.min(...xs)) * 1.75)
  let height = Math.max(least / 1.5, (Math.max(...ys) - Math.min(...ys)) * 1.55)
  if (width / height < RATIO.min) width = height * RATIO.min
  if (width / height > RATIO.max) height = width / RATIO.max

  return {
    west: middle.x - width / 2,
    east: middle.x + width / 2,
    south: middle.y - height / 2,
    north: middle.y + height / 2,
  }
}

type Point = readonly [x: number, y: number]

/** Обрезка многоугольника по одной стороне рамки (Сазерленд - Ходжман). */
const cut = (ring: Point[], axis: 0 | 1, limit: number, isBelow: boolean): Point[] => {
  const isIn = (point: Point) => (isBelow ? point[axis] <= limit : point[axis] >= limit)

  return ring.flatMap((point, i) => {
    const before = ring[(i + ring.length - 1) % ring.length] ?? point
    if (isIn(point) === isIn(before)) return isIn(point) ? [point] : []
    const part = (limit - before[axis]) / (point[axis] - before[axis])
    const edge: Point = [
      before[0] + (point[0] - before[0]) * part,
      before[1] + (point[1] - before[1]) * part,
    ]

    return isIn(point) ? [edge, point] : [edge]
  })
}

/** Лишние точки, которых на рисунке не видно (Дуглас - Пекер, порог в единицах рисунка). */
const simplify = (line: Point[], most: number): Point[] => {
  const first = line[0]
  const last = line.at(-1)
  if (line.length < 3 || !first || !last) return line
  const [dx, dy] = [last[0] - first[0], last[1] - first[1]]
  const length = Math.hypot(dx, dy)
  let far = 0
  let at = 0
  for (let i = 1; i < line.length - 1; i++) {
    const [x, y] = line[i] ?? first
    const gap = length
      ? Math.abs(dy * (x - first[0]) - dx * (y - first[1])) / length
      : Math.hypot(x - first[0], y - first[1])
    if (gap > far) {
      far = gap
      at = i
    }
  }
  if (far <= most) return [first, last]

  return [...simplify(line.slice(0, at + 1), most).slice(0, -1), ...simplify(line.slice(at), most)]
}

const isInside = ([x, y]: Point, ring: Ring) => {
  let isIn = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i] ?? [0, 0]
    const [bx, by] = ring[j] ?? [0, 0]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) isIn = !isIn
  }

  return isIn
}

const sizeOf = (line: Point[]) => {
  const xs = line.map(([x]) => x)
  const ys = line.map(([, y]) => y)

  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
}

export const frameOf = (points: readonly Place[], countries: readonly Country[]): MapFrame => {
  const { west, east, south, north } = boundsOf(points)
  const scale = WIDTH / (east - west)
  const height = Math.round((north - south) * scale)
  const at = ([lon, lat]: Point): Point => [
    (lon * RAD - west) * scale,
    (north - mercator(Math.max(-85, Math.min(85, lat)))) * scale,
  ]
  const air = 24

  const pathOf = (country: Country) =>
    country.rings
      .map((ring) => {
        let line = ring.map(at)
        line = cut(line, 0, -air, false)
        line = cut(line, 0, WIDTH + air, true)
        line = cut(line, 1, -air, false)
        line = cut(line, 1, height + air, true)
        const small = simplify([...line, ...(line[0] ? [line[0]] : [])], 0.7)
        // Острова мельче пикселя-другого на рисунке - просто сор.
        if (small.length < 4 || sizeOf(small) < 3) return ''

        return `M${small.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`
      })
      .join('')

  const lonLat = {
    west: west / RAD - 1,
    east: east / RAD + 1,
    south: (2 * Math.atan(Math.exp(south)) - Math.PI / 2) / RAD - 1,
    north: (2 * Math.atan(Math.exp(north)) - Math.PI / 2) / RAD + 1,
  }
  const seen = countries.filter(
    ({ box: [x1, y1, x2, y2] }) =>
      x2 > lonLat.west && x1 < lonLat.east && y2 > lonLat.south && y1 < lonLat.north,
  )
  // Своя страна - вся целиком, с островами, а не только кусок, на котором стоит точка.
  const homes = new Set(
    seen
      .filter((country) =>
        points.some((point) =>
          country.rings.some((ring) => isInside([point.lon, point.lat], ring)),
        ),
      )
      .map((country) => country.name),
  )
  const isHome = (country: Country) => homes.has(country.name)

  return {
    width: WIDTH,
    height,
    kx: RAD * scale,
    bx: -west * scale,
    ky: -scale,
    by: north * scale,
    land: seen.filter(isHome).map(pathOf).join(''),
    near: seen
      .filter((country) => !isHome(country))
      .map(pathOf)
      .join(''),
  }
}
