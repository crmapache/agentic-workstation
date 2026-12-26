import type { BlockOf } from '../schema/registry.ts'
import type { Draw } from './context.ts'
import { grid, room, canvas, figure, legend, smooth, scaleOf, ticksOf } from './figure.ts'
import type { Point, Scale } from './figure.ts'
import { pc, esc, tip, each } from './html.ts'

/** Графики по времени: линии, слои, столбцы. */
const xOf = (count: number) => (i: number) => (i / Math.max(1, count - 1)) * 100
const yOf =
  ({ low, high }: Scale) =>
  (value: number) =>
    100 - ((value - low) / (high - low)) * 100

/**
 * Полосы под курсор, по одной на точку. У крайней половина приходится мимо рисунка: лист срезает её, иначе
 * график из двух точек раздвигал бы страницу вбок и ловил бы мышь над соседней плиткой.
 */
const hitsOf = (hits: string) => `<div class="hits"><div>${hits}</div></div>`

/** Подписи снизу. Сколько их видно на своей ширине, решает runtime/fit-labels.ts. */
const feet = (cats: readonly string[]) => {
  const every = Math.ceil(cats.length / 8)
  const x = xOf(cats.length)

  return `<div class="feet">${each(cats, (cat, i) => (i % every === 0 ? `<span style="left:${pc(x(i))}">${esc(cat)}</span>` : ''))}</div>`
}

/** Линии по времени. Наведение - вертикаль с точками всех рядов; имена стоят у концов линий. */
export const lines = (block: BlockOf<'lines'>, d: Draw) => {
  const { cats, series, target } = block
  const shown = (value: number) => d.shown(value, block)
  const all = [...series.flatMap((one) => one.values), ...(target ? [target.value] : [])]
  const scale = scaleOf(block.min ?? Math.min(0, ...all), Math.max(...all), block.step)
  const x = xOf(cats.length)
  const y = yOf(scale)
  const width = 100 / Math.max(1, cats.length - 1)
  const paths = each(series, (one, n) => {
    const path = smooth(one.values.map((value, i) => [x(i), y(value)] as const))
    const wash = `<path class="wash" style="--c:var(--l1)" d="${path}L100 100L0 100Z"/>`

    return `${series.length === 1 ? wash : ''}<path class="stroke" style="--c:var(--l${n + 1})" d="${path}"/>`
  })
  const ends = series
    .map((one, n) => ({ n, name: one.name, value: one.values.at(-1) ?? 0 }))
    .map((end) => ({ ...end, at: y(end.value) }))
    .sort((a, b) => a.at - b.at)
  // Место у конца линии - на короткое имя: длинные стоят в легенде.
  const isApart =
    ends.length > 1 &&
    ends.every(
      (end, i) =>
        (i === 0 || end.at - (ends[i - 1]?.at ?? 0) > 11) &&
        shown(end.value).length + end.name.length <= 15,
    )
  const tick = ticksOf(d, scale, block)
  const hits = each(cats, (cat, i) => {
    const rows = series.map((one, n) => [`l${n + 1}`, one.name, shown(one.values[i] ?? 0)] as const)
    const plan = target ? [['ink-3', target.name, shown(target.value)] as const] : []
    const dots = each(
      series,
      (one, n) => `<i style="--c:var(--l${n + 1});top:${pc(y(one.values[i] ?? 0))}"></i>`,
    )

    return `<div class="hit" tabindex="0" style="left:${pc(x(i))};width:${pc(width)}" ${tip(cat, [...rows, ...plan])}>${dots}</div>`
  })
  const goal = target
    ? `<span class="target" style="top:${pc(y(target.value))}"><em>${esc(`${target.name} ${shown(target.value)}`)}</em></span>`
    : ''
  const names = isApart
    ? each(
        ends,
        (end) =>
          `<span class="end" style="top:${pc(end.at)}"><i style="--c:var(--l${end.n + 1})"></i><b>${esc(shown(end.value))}</b>${esc(end.name)}</span>`,
      )
    : ''

  return figure(
    d,
    block,
    `<div class="chart${isApart ? ' has-ends' : ''}" style="${room(scale, tick)}">${grid(scale, (value) => esc(tick(value)))}<div class="area-box">${canvas(paths, 'draw')}${goal}${hitsOf(hits)}${names}</div>${feet(cats)}</div>`,
    legend(
      series.map((one) => one.name),
      'l',
    ),
  )
}

/** Слои: из чего складывалось целое во времени. */
export const areas = (block: BlockOf<'areas'>, d: Draw) => {
  const { cats, series } = block
  const shown = (value: number) => d.shown(value, block)
  const sums = cats.map((_, i) => series.reduce((sum, one) => sum + (one.values[i] ?? 0), 0))
  const scale = scaleOf(0, Math.max(...sums), block.step)
  const x = xOf(cats.length)
  const y = yOf(scale)
  let base = cats.map(() => 0)
  const bands = each(series, (one, n) => {
    const next = base.map((value, i) => value + (one.values[i] ?? 0))
    const line = (values: number[]): Point[] => values.map((value, i) => [x(i), y(value)])
    const up = smooth(line(next))
    const down = smooth(line(base).reverse())
    base = next

    return `<path class="band" style="--c:var(--c${n + 1})" d="${up}L${down.slice(1)}Z"/>`
  })
  const tick = ticksOf(d, scale, block)
  const width = 100 / Math.max(1, cats.length - 1)
  const hits = each(cats, (cat, i) => {
    const rows = series.map((one, n) => [`c${n + 1}`, one.name, shown(one.values[i] ?? 0)] as const)

    return `<div class="hit" tabindex="0" style="left:${pc(x(i))};width:${pc(width)}" ${tip(cat, [...rows, ['ink-3', d.w.total, shown(sums[i] ?? 0)]])}></div>`
  })

  return figure(
    d,
    block,
    `<div class="chart" style="${room(scale, tick)}">${grid(scale, (value) => esc(tick(value)))}<div class="area-box">${canvas(bands, 'draw')}${hitsOf(hits)}</div>${feet(cats)}</div>`,
    legend(series.map((one) => one.name)),
  )
}

/** Столбцы по порядку, рядами друг на друге: сумма подписана над столбцом. */
export const columns = (block: BlockOf<'columns'>, d: Draw) => {
  const { cats, series, grouped, tight } = block
  const totals = cats.map((_, i) => {
    const values = series.map((one) => Math.max(0, one.values[i] ?? 0))

    return grouped ? Math.max(...values) : values.reduce((sum, value) => sum + value, 0)
  })
  const scale = scaleOf(0, Math.max(...totals), block.step)
  const tick = ticksOf(d, scale)
  const size = (value: number) => pc((Math.max(0, value) / scale.high) * 100)
  const cols = each(cats, (cat, i) => {
    const rows = series.map(
      (one, n) => [`c${n + 1}`, one.name, d.shown(one.values[i] ?? 0, block)] as const,
    )
    const parts = series.map(
      (one, n) =>
        `<i class="seg" style="--c:var(--c${n + 1});height:${size(one.values[i] ?? 0)}"></i>`,
    )
    const total = grouped || tight ? '' : d.num(totals[i] ?? 0)

    return `<div class="col" tabindex="0" ${tip(cat, rows)}><div class="stack"><span class="total" data-align-ignore="число стоит над своим столбцом" style="bottom:${size(totals[i] ?? 0)}">${total}</span>${(grouped ? parts : parts.reverse()).join('')}</div><span class="cat"><em>${esc(cat)}</em></span></div>`
  })

  return figure(
    d,
    block,
    `<div class="plot${grouped ? ' is-grouped' : ''}${tight ? ' is-tight' : ''}" style="${room(scale, tick)}">${grid(scale, (value) => esc(tick(value)))}<div class="cols">${cols}</div></div>`,
    legend(series.map((one) => one.name)),
  )
}

/** Профиль: одна плавная линия с заливкой и подписями точек. */
export const profile = (block: BlockOf<'profile'>, d: Draw) => {
  const { points, along } = block
  const from = points[0]?.x ?? 0
  const run = (points.at(-1)?.x ?? 1) - from || 1
  const top = scaleOf(0, Math.max(...points.map((point) => point.y)) * 1.12).high
  const at = (point: { x: number; y: number }): Point => [
    ((point.x - from) / run) * 100,
    100 - (point.y / top) * 100,
  ]
  const line = smooth(points.map(at))
  const marks = each(
    points.filter((point) => point.name),
    (point) => {
      const [x, y] = at(point)
      const name = point.name ?? ''
      const rows = [
        ['seq', block.name ?? d.w.value, d.shown(point.y, block)] as const,
        ...(along ? [['rest', along.name, d.shown(point.x, along)] as const] : []),
      ]

      return `<span class="mark" data-side="${x > 85 ? 'end' : x < 8 ? 'start' : 'mid'}" tabindex="0" style="left:${pc(x)};top:${pc(y)}" ${tip(name, rows)}><em>${esc(name)}<small>${esc(d.shown(point.y, block))}</small></em></span>`
    },
  )

  return figure(
    d,
    block,
    `<div class="profile"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="${line}L100 100L0 100Z"/><path class="line" d="${line}"/></svg>${marks}</div>`,
  )
}
