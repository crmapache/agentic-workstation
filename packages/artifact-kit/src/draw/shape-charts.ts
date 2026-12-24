import type { BlockOf } from '../schema/registry.ts'
import type { Draw } from './context.ts'
import { grid, room, canvas, figure, legend, scaleOf, ticksOf, axisNames } from './figure.ts'
import { pc, px, esc, tip, each, longest } from './html.ts'

/** Точки, паутина, потоки, водопад, площади. */

/** Точки: как связаны две величины. Групп не больше трёх, размер точки - третья величина. */
export const dots = (block: BlockOf<'dots'>, d: Draw) => {
  const { points, x, y, size, groups = [] } = block
  const axis = (of: typeof x, values: number[]) =>
    scaleOf(
      of.min ?? Math.min(0, ...values),
      of.max ?? Math.max(...values),
      of.step,
      of.min !== undefined && of.max !== undefined && of.max > of.min,
    )
  const xs = axis(
    x,
    points.map((point) => point.x),
  )
  const ys = axis(
    y,
    points.map((point) => point.y),
  )
  const big = Math.max(1e-9, ...points.map((point) => point.size ?? 0))
  const color = (group = 0) => (groups.length > 1 ? `c${group + 1}` : 'mid')
  const marks = each(points, (point, i) => {
    const left = ((point.x - xs.low) / (xs.high - xs.low)) * 100
    const top = 100 - ((point.y - ys.low) / (ys.high - ys.low)) * 100
    const width = point.size ? `;--size:${Math.round(14 + Math.sqrt(point.size / big) * 40)}px` : ''
    const rows = [
      [color(point.group), x.name, d.shown(point.x, x)] as const,
      ['rest', y.name, d.shown(point.y, y)] as const,
      ...(point.size && size ? [['rest', size.name, d.shown(point.size, size)] as const] : []),
    ]

    return `<i tabindex="0" style="--c:var(--${color(point.group)});--i:${i % 12};left:${pc(left)};top:${pc(top)}${width}" ${tip(point.name, rows)}>${point.size ? `<em>${esc(point.name)}</em>` : ''}</i>`
  })
  const [tickX, tickY] = [ticksOf(d, xs, x), ticksOf(d, ys, y)]
  const feet = each(
    xs.ticks,
    (tick) =>
      `<span style="left:${pc(((tick - xs.low) / (xs.high - xs.low)) * 100)}">${esc(tickX(tick))}</span>`,
  )

  return figure(
    d,
    block,
    `<div data-align-ignore="имя стоит под своим кружком" class="chart scatter${size ? ' has-size' : ''}" style="${room(ys, tickY)}">${grid(ys, (value) => esc(tickY(value)))}<div class="area-box">${marks}</div><div class="feet">${feet}</div></div>${axisNames(y.name, x.name, size?.name)}`,
    legend(groups),
  )
}

/** Имя мерки строками: слово целиком, в строке не больше полутора десятков букв. */
const linesOf = (name: string) =>
  name.split(/\s+/).reduce<string[]>((lines, word) => {
    const last = lines.at(-1)
    if (last !== undefined && last.length + word.length < 15)
      lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)

    return lines
  }, [])

/** Паутина: профиль по нескольким меркам. Форм не больше двух. */
export const radar = (block: BlockOf<'radar'>, d: Draw) => {
  const { axes, series } = block
  const max = block.max ?? Math.max(10, ...series.flatMap((one) => one.values))
  const at = (i: number, value: number, radius = 92) => {
    const angle = (i / axes.length) * Math.PI * 2 - Math.PI / 2
    const part = Math.max(0, value) / max

    return [160 + Math.cos(angle) * radius * part, 124 + Math.sin(angle) * radius * part] as const
  }
  const shape = (values: readonly number[]) =>
    values
      .map((value, i) =>
        at(i, value)
          .map((n) => n.toFixed(1))
          .join(','),
      )
      .join(' ')
  const webs = each(
    [0.25, 0.5, 0.75, 1],
    (part) => `<polygon class="web" points="${shape(axes.map(() => max * part))}"/>`,
  )
  const names = axes.map(linesOf)
  // Длинным именам места по бокам нужно больше: лист рисунка шире, а не буквы за его краем.
  const side = Math.max(0, Math.max(...names.flat().map((one) => one.length)) - 7) * 7
  const rise = (Math.max(...names.map((rows) => rows.length)) - 1) * 14
  const spokes = each(axes, (_, i) => {
    const [x, y] = at(i, max)
    const [tx, ty] = at(i, max, 110)
    const anchor = Math.abs(tx - 160) < 12 ? 'middle' : tx > 160 ? 'start' : 'end'
    const rows = names[i] ?? []
    // Верхнее имя растёт вверх, нижнее - вниз, боковые стоят по середине своей спицы.
    const part = anchor !== 'middle' ? 0.5 : ty < 124 ? 1 : 0
    const top = ty + 4 - (rows.length - 1) * 14 * part

    return `<line class="web" x1="160" y1="124" x2="${px(x)}" y2="${px(y)}"/><text text-anchor="${anchor}">${each(rows, (one, n) => `<tspan x="${px(tx)}" y="${px(top + n * 14)}">${esc(one)}</tspan>`)}</text>`
  })
  const form = (n: number, body: string) =>
    `<g class="form" style="--c:var(--l${n + 1});--i:${n}">${body}</g>`
  const tipOf = (i: number) =>
    series.map((one, k) => [`l${k + 1}`, one.name, d.num(one.values[i] ?? 0)] as const)
  // Сначала все фигуры, потом все точки: чужая заливка не закрывает точку от курсора.
  const fills = each(series, (one, n) => form(n, `<polygon points="${shape(one.values)}"/>`))
  const points = each(series, (one, n) =>
    form(
      n,
      each(one.values, (value, i) => {
        const [x, y] = at(i, value)

        return `<circle cx="${px(x)}" cy="${px(y)}" r="4.5" ${tip(axes[i] ?? '', tipOf(i))}/>`
      }),
    ),
  )

  return figure(
    d,
    block,
    `<svg class="radar" viewBox="${-side} ${-rise} ${320 + 2 * side} ${250 + 2 * rise}" role="img" aria-label="${esc(block.title)}">${webs}${spokes}${fills}${points}</svg>`,
    legend(
      series.map((one) => one.name),
      'l',
    ),
  )
}

/** Водопад: как из одного числа получилось другое. */
export const waterfall = (block: BlockOf<'waterfall'>, d: Draw) => {
  let level = 0
  const rows = block.items.map((item) => {
    const from = item.total ? 0 : level
    level = item.total ? item.value : level + item.value

    return { ...item, level, low: Math.min(from, level), high: Math.max(from, level) }
  })
  const scale = scaleOf(
    Math.min(0, ...rows.map((row) => row.low)),
    Math.max(...rows.map((row) => row.high)),
    block.step,
  )
  const at = (value: number) => ((value - scale.low) / (scale.high - scale.low)) * 100
  const shown = (value: number) => d.shown(value, block)
  const tick = ticksOf(d, scale, block)
  const steps = each(rows, (row, i) => {
    const sign = row.total || row.value < 0 ? '' : '+'
    const text = `${sign}${shown(row.value)}`
    const bare = `${sign}${d.shown(row.value, { prefix: block.prefix })}`
    const unit = block.unit ? `<small>${esc(block.unit)}</small>` : ''
    const kind = row.total ? 'is-total' : row.value < 0 ? 'is-neg' : 'is-pos'
    const color = row.total ? 'mid' : row.value < 0 ? 'neg' : 'good-mid'
    const next = i < rows.length - 1 ? `<u style="bottom:${pc(at(row.level))}"></u>` : ''

    return `<div class="step" style="--i:${i};left:${pc((i / rows.length) * 100)};width:${pc(100 / rows.length)}" ${tip(row.label, [[color, row.total ? d.w.total : d.w.change, text]])}><i class="${kind}" style="bottom:${pc(at(row.low))};height:${pc(Math.max(at(row.high) - at(row.low), 0.8))}"></i><b style="bottom:${pc(at(row.high))}">${esc(bare)}${unit}</b>${next}</div>`
  })

  return figure(
    d,
    block,
    `<div class="chart fall" style="${room(scale, tick)}">${grid(scale, (value) => esc(tick(value)))}<div class="area-box">${steps}</div><div class="feet is-slots">${each(rows, (row) => `<span><em>${esc(row.label)}</em></span>`)}</div></div>`,
  )
}

interface Box {
  item: { label: string; value: number }
  x: number
  y: number
  w: number
  h: number
}

/** Раскладка площадей квадратами. 1.9 - пропорция поля: сторона считается в настоящих единицах. */
const lay = (list: Box['item'][], x: number, y: number, w: number, h: number): Box[] => {
  if (!list.length) return []
  const sum = list.reduce((all, item) => all + item.value, 0)
  const isWide = w * 1.9 > h
  const partOf = (row: Box['item'][]) => row.reduce((all, item) => all + item.value, 0) / sum
  const worst = (row: Box['item'][]) => {
    const part = partOf(row)

    return Math.max(
      ...row.map((item) => {
        const k = item.value / (part * sum)
        const a = isWide ? w * part * 1.9 : w * k * 1.9
        const b = isWide ? h * k : h * part

        return Math.max(a / b, b / a)
      }),
    )
  }
  let best = 1
  while (best < list.length && worst(list.slice(0, best + 1)) <= worst(list.slice(0, best))) best++
  const row = list.slice(0, best)
  const part = partOf(row)
  let off = 0
  const boxes = row.map((item) => {
    const k = item.value / (part * sum)
    const box = isWide
      ? { item, x, y: y + h * off, w: w * part, h: h * k }
      : { item, x: x + w * off, y, w: w * k, h: h * part }
    off += k

    return box
  })
  const rest = list.slice(best)

  return [
    ...boxes,
    ...(isWide
      ? lay(rest, x + w * part, y, w * (1 - part), h)
      : lay(rest, x, y + h * part, w, h * (1 - part))),
  ]
}

/** Площади: много частей разного размера. Подпись видна только там, где влезает, кегль - по её слову. */
export const treemap = (block: BlockOf<'treemap'>, d: Draw) => {
  const total = block.items.reduce((sum, item) => sum + item.value, 0)
  const max = Math.max(...block.items.map((item) => item.value))
  const boxes = lay(
    [...block.items].sort((a, b) => b.value - a.value),
    0,
    0,
    100,
    100,
  )

  return figure(
    d,
    block,
    `<div class="treemap">${each(boxes, ({ item, x, y, w, h }, i) => {
      const rows = [
        ['mid', d.w.size, d.shown(item.value, block)],
        ['rest', d.w.share, `${Math.round((item.value / total) * 100)}%`],
      ] as const

      return `<div style="--i:${i};--k:${px(item.value / max)};--len:${longest([item.label])};left:${pc(x)};top:${pc(y)};width:${pc(w)};height:${pc(h)}" ${tip(item.label, rows)}><p><b>${esc(item.label)}</b><span>${esc(d.shown(item.value, block))}</span></p></div>`
    })}</div>`,
  )
}

interface Side {
  y: number
  h: number
  value: number
  used: number
  scale: number
}

/** Потоки: откуда и куда уходит величина. */
export const flows = (block: BlockOf<'flows'>, d: Draw) => {
  const { links } = block
  const sum = links.reduce((all, link) => all + link.value, 0) || 1
  const place = (end: 'from' | 'to') => {
    const names = [...new Set(links.map((link) => link[end]))]
    const free = Math.max(20, 100 - 5 * (names.length - 1))
    const gap = names.length > 1 ? (100 - free) / (names.length - 1) : 0
    let y = 0

    return new Map<string, Side>(
      names.map((name) => {
        const value = links.reduce((all, link) => all + (link[end] === name ? link.value : 0), 0)
        const h = (value / sum) * free
        const side = { y, h, value, used: 0, scale: free / sum }
        y += h + gap

        return [name, side]
      }),
    )
  }
  const from = place('from')
  const to = place('to')
  const left = [...from.keys()]
  const colorOf = (name: string) => `c${(left.indexOf(name) % 4) + 1}`
  const paths = each(links, (link) => {
    const a = from.get(link.from)
    const b = to.get(link.to)
    if (!a || !b) return ''
    const [y1, y2, h1, h2] = [
      a.y + a.used,
      b.y + b.used,
      link.value * a.scale,
      link.value * b.scale,
    ]
    a.used += h1
    b.used += h2

    return `<path style="--c:var(--${colorOf(link.from)})" d="M0 ${px(y1)}C50 ${px(y1)} 50 ${px(y2)} 100 ${px(y2)}L100 ${px(y2 + h2)}C50 ${px(y2 + h2)} 50 ${px(y1 + h1)} 0 ${px(y1 + h1)}Z" ${tip(`${link.from} → ${link.to}`, [[colorOf(link.from), d.w.amount, d.shown(link.value, block)]])}/>`
  })
  const side = (sides: Map<string, Side>, name: 'from' | 'to') =>
    `<div class="sankey-side is-${name}">${each(
      [...sides],
      ([one, { y, h, value }]) =>
        `<div style="top:${pc(y)};height:${pc(h)}"><i style="--c:var(--${name === 'from' ? colorOf(one) : 'ink-3'})"></i><p><b>${esc(one)}</b><span>${esc(d.shown(value, block))}</span></p></div>`,
    )}</div>`

  return figure(
    d,
    block,
    `<div class="sankey" data-align-ignore="подписи сторон стоят у своих потоков, а не в один ряд">${side(from, 'from')}${canvas(paths)}${side(to, 'to')}</div>`,
  )
}
