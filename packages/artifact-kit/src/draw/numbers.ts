import type { BlockOf } from '../schema/registry.ts'
import type { Draw } from './context.ts'
import { figure, smooth } from './figure.ts'
import { pc, px, esc, tip, each, icon, longest } from './html.ts'

/** Искра: ход величины без осей, последняя точка выделена. */
export const spark = (d: Draw, values: readonly number[]) => {
  const low = Math.min(...values)
  const high = Math.max(...values)
  const last = values.length - 1
  const points = values.map(
    (value, i) => [(i / last) * 100, 90 - ((value - low) / (high - low || 1)) * 80] as const,
  )
  const path = smooth(points)
  const words = `${d.num(values[0] ?? 0)} → ${d.num(values[last] ?? 0)}`

  return `<span class="spark" role="img" aria-label="${esc(words)}"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="area" d="${path}L100 100L0 100Z"/><path class="line" d="${path}"/></svg><i style="top:${pc(points[last]?.[1] ?? 50)}"></i></span>`
}

/** Кегль чисел один на ряд: по самому длинному, единица мельче вдвое. */
const lettersIn = (block: BlockOf<'stats'>, d: Draw) =>
  Math.max(
    ...block.items.map(({ value, unit = '' }) => {
      const shown = typeof value === 'number' ? d.num(value) : value

      return shown.length + (unit ? unit.length / 2 + 0.5 : 0)
    }),
  )

export const stats = (block: BlockOf<'stats'>, d: Draw) =>
  `<div class="stats" data-count="${block.items.length}" style="--len:${px(lettersIn(block, d))}" data-align-ignore="соседние плитки, подпись бывает в две строки">${each(
    block.items,
    ({ label, value, unit, note, tone, dir, trend }) => {
      const sign = dir ? icon(dir === 'up' ? 'arrow-up-right' : 'arrow-down-right', 16) : ''
      const shown = typeof value === 'number' ? d.num(value) : value

      return `<div class="stat"><div class="stat-label">${d.text(label)}</div><div class="stat-value"><span>${esc(shown)}</span>${unit ? `<small>${esc(unit)}</small>` : ''}</div>${trend ? spark(d, trend) : ''}${note ? `<div class="stat-note"${tone ? ` data-tone="${esc(tone)}"` : ''}>${sign}<span>${d.text(note)}</span></div>` : ''}</div>`
    },
  )}</div>`

/** Кольца хода: сколько пройдено от целого, по одному на дело. */
export const rings = (block: BlockOf<'rings'>, d: Draw) =>
  figure(
    d,
    block,
    `<div class="rings" style="--word:${longest(block.items.flatMap(({ label, hint = '' }) => [label, hint]))}">${each(
      block.items,
      ({ label, value, hint }, i) =>
        `<div><svg viewBox="0 0 100 100" role="img" aria-label="${esc(label)}: ${d.num(value)}%"><circle class="track" cx="50" cy="50" r="42"/><circle class="run" style="--size:${px(value)};--i:${i}" cx="50" cy="50" r="42" pathLength="100"/></svg><b>${d.num(value)}%</b><span>${esc(label)}</span>${hint ? `<small>${esc(hint)}</small>` : ''}</div>`,
    )}</div>`,
  )

/** Цели: сделано против задуманного. Черта - цель. */
export const goals = (block: BlockOf<'goals'>, d: Draw) =>
  figure(
    d,
    block,
    `<ul class="goals">${each(block.items, ({ label, value, target }, i) => {
      const top = Math.max(value, target) * 1.12
      const rows = [
        ['mid', d.w.done, d.shown(value, block)],
        ['ink', d.w.goal, d.shown(target, block)],
      ] as const

      return `<li style="--i:${i}" ${tip(label, rows)}><p><b>${esc(label)}</b><span><em>${d.num(value)}</em> / ${esc(d.shown(target, block))}</span></p><div><i class="${value >= target ? 'is-met' : ''}" style="width:${pc((value / top) * 100)}"></i><u style="left:${pc((target / top) * 100)}"></u></div></li>`
    })}</ul>`,
  )

/** Доли одного целого: полоса и строки с числами - цвет никогда не один. */
export const share = (block: BlockOf<'share'>, d: Draw) => {
  const sum = block.segments.reduce((all, item) => all + item.value, 0) || 1
  const bar = each(
    block.segments,
    (item, i) =>
      `<i class="${item.rest ? 'rest' : ''}" style="--c:var(--c${i + 1});flex:${px(Math.max(item.value / sum, 0.002) * 100)} 0 0" ${tip(item.label, [[item.rest ? 'rest' : `c${i + 1}`, d.w.share, d.shown(item.value, block)]])}></i>`,
  )
  const rows = each(
    block.segments,
    (item, i) =>
      `<li><i class="${item.rest ? 'rest' : ''}" style="--c:var(--c${i + 1})"></i><span>${esc(item.label)}</span><b>${esc(d.shown(item.value, block))}</b></li>`,
  )

  return figure(d, block, `<div class="share">${bar}</div><ul class="share-rows">${rows}</ul>`)
}

/** Кольцо: одно целое до четырёх частей, числа рядом. */
export const donut = (block: BlockOf<'donut'>, d: Draw) => {
  const sum = block.segments.reduce((all, item) => all + item.value, 0) || 1
  let from = 0
  const arcs = each(block.segments, (item, i) => {
    const size = (item.value / sum) * 100
    const rows = [
      [`c${i + 1}`, d.w.share, `${Math.round(size)}%`],
      ['rest', d.w.value, d.shown(item.value, block)],
    ] as const
    const arc = `<circle style="--c:var(--c${i + 1});--from:${px(-from)};--size:${px(Math.max(size - 1.6, 0.4))};--i:${i}" cx="50" cy="50" r="39" pathLength="100" ${tip(item.label, rows)}/>`
    from += size

    return arc
  })
  const rows = each(
    block.segments,
    (item, i) =>
      `<li><i style="--c:var(--c${i + 1})"></i><span>${esc(item.label)}</span><b>${esc(d.shown(item.value, block))}</b></li>`,
  )

  const center = block.center?.value ?? d.shown(sum, block)

  return figure(
    d,
    block,
    `<div class="donut"><div class="donut-ring" style="--len:${center.length}"><svg viewBox="0 0 100 100" role="img" aria-label="${esc(block.title)}">${arcs}</svg><p><b>${esc(center)}</b><span>${esc(block.center?.label ?? d.w.total)}</span></p></div><ul class="share-rows">${rows}</ul></div>`,
  )
}
