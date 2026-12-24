import type { BlockOf } from '../schema/registry.ts'
import type { Draw } from './context.ts'
import { figure, legend } from './figure.ts'
import { pc, cap, esc, tip, each } from './html.ts'

/** Полосы и строки: сравнить, расставить, показать было и стало. */

/** Полосы по величине. Есть отрицательные - расходятся от нуля. */
export const bars = (block: BlockOf<'bars'>, d: Draw) => {
  const { items } = block
  const low = Math.min(0, ...items.map((item) => item.value))
  const high = Math.max(0, ...items.map((item) => item.value))
  const all = high - low || 1
  const zero = (-low / all) * 100
  const rows = each(items, ({ label, value, hint }, i) => {
    const size = (Math.abs(value) / all) * 100
    const shown = d.shown(value, block)

    return `<li style="--i:${i}" ${tip(label, [[value < 0 ? 'neg' : 'mid', hint ?? d.w.value, shown]])}><span>${esc(label)}</span><div><i class="${value < 0 ? 'is-neg' : ''}" style="left:${pc(value < 0 ? zero - size : zero)};width:${pc(size)}"></i></div><b>${low < 0 && value > 0 ? '+' : ''}${esc(shown)}</b></li>`
  })

  return figure(
    d,
    block,
    `<ul class="bars${low < 0 ? ' is-split' : ''}" style="--zero:${pc(zero)}">${rows}</ul>`,
  )
}

/** Было и стало по каждой строке: две точки и отрезок между ними. */
export const change = (block: BlockOf<'change'>, d: Draw) => {
  const [before, after] = block.names ?? [d.w.before, d.w.after]
  const top = Math.max(1e-9, ...block.items.flatMap((item) => [item.from, item.to])) * 1.06
  const keys = `<div class="legend"><span class="key"><i class="is-hollow"></i>${cap(before)}</span><span class="key"><i style="--c:var(--c2)"></i>${cap(after)}</span></div>`
  const rows = each(block.items, ({ label, from, to }, i) => {
    const a = (from / top) * 100
    const b = (to / top) * 100
    const tips = [
      ['mid', before, d.shown(from, block)],
      ['c2', after, d.shown(to, block)],
    ] as const

    return `<li style="--i:${i}" ${tip(label, tips)}><span>${esc(label)}</span><div><u style="left:${pc(Math.min(a, b))};width:${pc(Math.abs(b - a))}"></u><i style="left:${pc(a)}"></i><i class="is-to" style="left:${pc(b)}"></i></div><b>${d.num(from)} → ${esc(d.shown(to, block))}</b></li>`
  })

  return figure(d, block, `<ul class="range">${rows}</ul>`, keys)
}

/** Доли по строкам: из чего состоит каждая, когда важны части, а не общий размер. */
export const shares = (block: BlockOf<'shares'>, d: Draw) =>
  figure(
    d,
    block,
    `<ul class="stacks">${each(block.items, ({ label, values }, i) => {
      const sum = values.reduce((all, value) => all + value, 0) || 1
      const part = (value: number) => Math.round((value / sum) * 100)
      const rows = values.map(
        (value, n) => [`c${n + 1}`, block.parts[n] ?? '', `${part(value)}%`] as const,
      )
      const pieces = each(values, (value, n) =>
        value
          ? `<i style="--c:var(--c${n + 1});flex:${part(value)}">${part(value) > 9 ? `<b class="line">${part(value)}%</b>` : ''}</i>`
          : '',
      )

      return `<li style="--i:${i}"><span>${esc(label)}</span><div ${tip(label, rows)}>${pieces}</div></li>`
    })}</ul>`,
    legend(block.parts),
  )

/** Воронка: сколько дошло до каждого шага и сколько потерялось между ними. */
export const funnel = (block: BlockOf<'funnel'>, d: Draw) => {
  const first = block.items[0]?.value || 1
  const last = Math.max(1, block.items.length - 1)

  return figure(
    d,
    block,
    `<ol class="funnel">${each(block.items, ({ label, value }, i) => {
      const part = (value / first) * 100
      const before = block.items[i - 1]?.value ?? 0
      const kept =
        i && before
          ? `<em>${esc(d.w.goOn.replace('{n}', `${Math.round((value / before) * 100)}%`))}</em>`
          : ''
      const rows = [
        ['mid', d.w.count, d.num(value)],
        ['rest', d.w.ofFirst, `${Math.round(part)}%`],
      ] as const

      return `<li style="--i:${i};--part:${pc(part)};--dark:${i / last}" ${tip(label, rows)}><span>${esc(label)}</span><div><i></i></div><b>${d.num(value)}</b>${kept}</li>`
    })}</ol>`,
  )
}

/** Тепловая сетка: одна величина - один тон, от бледного к полному. Шкала подписана. */
export const heat = (block: BlockOf<'heat'>, d: Draw) => {
  const { rows, cols, values } = block
  const max = Math.max(...values.flat()) || 1
  const every = Math.max(1, Math.ceil(cols.length / 6))
  const level = (value: number) => (value > 0 ? Math.ceil((value / max) * 5) : 0)
  const head = `<span></span>${each(cols, (col, i) => `<span class="heat-col${(i / every) % 2 === 1 ? ' is-extra' : ''}">${i % every === 0 ? esc(col) : ''}</span>`)}`
  const body = each(
    rows,
    (row, r) =>
      `<span class="heat-row">${esc(row)}</span>${each(values[r] ?? [], (value, c) => `<i style="--v:${level(value)}" ${tip(`${row}, ${cols[c] ?? ''}`, [['seq', block.name, d.num(value)]])}></i>`)}`,
  )
  const steps = each([0, 1, 2, 3, 4, 5], (value) => `<i style="--v:${value}"></i>`)

  return figure(
    d,
    block,
    `<div class="heat" role="img" aria-label="${esc(block.title)}" style="--cols:${cols.length}">${head}${body}</div><div class="heat-scale" aria-hidden="true">${cap(d.w.less)}${steps}${cap(d.w.more)}</div>`,
  )
}

/** Год по дням: ритм и пропуски. */
export const year = (block: BlockOf<'year'>, d: Draw) => {
  const first = new Date(`${block.start}T12:00:00Z`)
  const lead = first.getUTCDay()
  const max = Math.max(...block.values) || 1
  const dayOf = (i: number) => new Date(first.getTime() + i * 86_400_000).toISOString().slice(0, 10)
  const weeks = Math.ceil((lead + block.values.length) / 7)
  const months = block.values.flatMap((_, i) => {
    const day = dayOf(i)

    return day.endsWith('-01')
      ? [`<span style="grid-column:${Math.floor((lead + i) / 7) + 1}">${esc(d.month(day))}</span>`]
      : []
  })
  const cells = each(block.values, (value, i) => {
    const level = value > 0 ? Math.ceil((value / max) * 5) : 0

    return `<i style="--v:${level};--i:${Math.floor((lead + i) / 7)}" ${tip(d.day(dayOf(i), 'long'), [['seq', block.name, d.num(value)]])}></i>`
  })

  return figure(
    d,
    block,
    `<div class="year-scroll"><div class="year-names" style="--weeks:${weeks}">${months.join('')}</div><div class="year" style="--weeks:${weeks}" role="img" aria-label="${esc(block.title)}">${'<s></s>'.repeat(lead)}${cells}</div></div>`,
  )
}
